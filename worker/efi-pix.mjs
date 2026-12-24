// Efí Bank Pix API client using Cloudflare Workers mTLS certificate binding (env.EFI_CERT).
const EFI_BASES = {
  live: 'https://pix.api.efipay.com.br',
  sandbox: 'https://pix-h.api.efipay.com.br'
};

export const efiModes = ['sandbox', 'live'];
export const efiBase = mode => EFI_BASES[mode] || EFI_BASES.live;
export const efiTxidValid = v => typeof v === 'string' && /^[a-zA-Z0-9]{26,35}$/.test(v);
export const efiTxid = () => crypto.randomUUID().replace(/-/g, '');

export const efiProxyConfigured = env => !!(env?.EFI_PROXY_URL && env?.EFI_PROXY_SECRET);
export const efiCertFor = (env, mode) => {
  const specific = env?.['EFI_CERT_' + String(mode).toUpperCase()];
  if (specific && typeof specific.fetch === 'function') return specific;
  if (env?.EFI_CERT && typeof env.EFI_CERT.fetch === 'function') return env.EFI_CERT;
  return null;
};
export const efiCertBound = env => efiProxyConfigured(env)
  || efiModes.some(m => typeof env?.['EFI_CERT_' + m.toUpperCase()]?.fetch === 'function')
  || typeof env?.EFI_CERT?.fetch === 'function';
export const efiTransport = env => efiProxyConfigured(env)
  ? 'proxy'
  : (efiCertBound(env) ? 'mtls' : 'none');

async function efiRequest(env, mode, path, options = {}) {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'ArquivosDimas/1.0',
    ...(options.headers || {})
  };
  let res;
  if (env?.EFI_PROXY_URL && env?.EFI_PROXY_SECRET) {
    const proxyUrl = String(env.EFI_PROXY_URL).replace(/\/+$/, '') + '/proxy';
    res = await fetch(proxyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-proxy-secret': env.EFI_PROXY_SECRET
      },
      body: JSON.stringify({
        mode: mode === 'live' ? 'live' : 'sandbox',
        path,
        method: options.method || 'GET',
        headers,
        body: options.body ?? null
      })
    });
  } else {
    const cert = efiCertFor(env, mode);
    if (!cert) throw new Error('Certificado mTLS EFI_CERT não configurado no Worker.');
    res = await cert.fetch(efiBase(mode) + path, { ...options, headers });
  }
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 300) }; }
  }
  if (!res.ok) {
    const detail = data?.mensagem || data?.error_description || data?.detail || data?.title || data?.error || data?.raw?.slice(0, 160) || ('HTTP ' + res.status);
    const err = new Error('Efí Bank: ' + detail);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data || {};
}

export async function efiToken(env, cred, mode) {
  if (!cred?.client_id || !cred?.client_secret) {
    throw new Error('Credenciais do Efí Bank incompletas.');
  }
  const auth = btoa(cred.client_id + ':' + cred.client_secret);
  const data = await efiRequest(env, mode, '/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + auth,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ grant_type: 'client_credentials' })
  });
  if (!data.access_token) throw new Error('Efí Bank não retornou access_token.');
  return data.access_token;
}

export async function efiCreateCharge(env, cred, mode, { txid, amountCents, cpf, name, expiresInSec = 3600, description = 'Pedido Arquivos Dimas' }) {
  if (!efiTxidValid(txid)) throw new Error('txid inválido.');
  if (!cred?.pix_key) throw new Error('Chave Pix da Efí não configurada.');
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error('Valor inválido.');
  const token = await efiToken(env, cred, mode);
  const original = (amountCents / 100).toFixed(2);
  const payload = {
    calendario: { expiracao: Math.max(60, Math.min(86400, Math.floor(expiresInSec))) },
    valor: { original },
    chave: cred.pix_key,
    solicitacaoPagador: String(description || 'Pedido').slice(0, 140)
  };
  if (cpf && /^\d{11}$/.test(cpf)) {
    payload.devedor = { cpf, nome: String(name || 'Cliente').slice(0, 200) };
  }
  const cob = await efiRequest(env, mode, '/v2/cob/' + encodeURIComponent(txid), {
    method: 'PUT',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  let pixCopyPaste = cob.pixCopiaECola || '';
  let pixQrBase64 = '';
  const locId = cob.loc?.id;
  if (locId != null) {
    const qr = await efiRequest(env, mode, '/v2/loc/' + encodeURIComponent(String(locId)) + '/qrcode', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token }
    });
    pixCopyPaste = qr.qrcode || pixCopyPaste;
    pixQrBase64 = typeof qr.imagemQrcode === 'string'
      ? qr.imagemQrcode.replace(/^data:image\/png;base64,/i, '')
      : '';
  }
  return { cob, txid: cob.txid || txid, pixCopyPaste, pixQrBase64 };
}

export async function efiGetCharge(env, cred, mode, txid) {
  if (!efiTxidValid(txid)) throw new Error('txid inválido.');
  const token = await efiToken(env, cred, mode);
  return efiRequest(env, mode, '/v2/cob/' + encodeURIComponent(txid), {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + token }
  });
}

export async function efiRegisterWebhook(env, cred, mode, webhookUrl) {
  if (!cred?.pix_key) throw new Error('Chave Pix da Efí não configurada.');
  if (!/^https:\/\//i.test(String(webhookUrl))) throw new Error('A URL do webhook precisa usar HTTPS.');
  const token = await efiToken(env, cred, mode);
  // O Cloudflare Workers não pode exigir o certificado público da Efí em requisições
  // de entrada (mTLS de servidor). Com skip-mTLS a Efí valida apenas a entrega HTTPS
  // e a autenticidade é garantida pelo token secreto na URL do webhook.
  return efiRequest(env, mode, '/v2/webhook/' + encodeURIComponent(cred.pix_key), {
    method: 'PUT',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'x-skip-mtls-checking': 'true'
    },
    body: JSON.stringify({ webhookUrl })
  });
}

export async function efiTestConnection(env, cred, mode) {
  const transport = efiTransport(env);
  if (transport === 'none') {
    return { ok: false, cert_bound: false, transport, message: 'Configure EFI_PROXY_URL/EFI_PROXY_SECRET ou o binding EFI_CERT no Worker.' };
  }
  if (!cred?.client_id || !cred?.client_secret || !cred?.pix_key) {
    return { ok: false, cert_bound: true, transport, message: 'Preencha client_id, client_secret e pix_key da Efí.' };
  }
  await efiToken(env, cred, mode);
  return { ok: true, cert_bound: true, transport, mode, pix_key_configured: true, webhook_configured: !!cred.webhook_secret };
}
