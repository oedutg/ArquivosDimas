CREATE INDEX IF NOT EXISTS owner_orders_mp_payment ON owner_orders(json_extract(data,'$.payment.mpPaymentId'));
CREATE INDEX IF NOT EXISTS owner_orders_pp_payment ON owner_orders(json_extract(data,'$.payment.paypalOrderId'));
CREATE INDEX IF NOT EXISTS owner_orders_payment_state ON owner_orders(json_extract(data,'$.payment.provider'),json_extract(data,'$.payment.status'),json_extract(data,'$.payment.mode'));
CREATE INDEX IF NOT EXISTS owner_orders_pp_capture ON owner_orders(json_extract(data,'$.payment.captureId'),json_extract(data,'$.payment.mode'));
