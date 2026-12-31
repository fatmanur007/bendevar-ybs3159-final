-- 0046 · Hesabın açılış yöntemi: CRM müşteri kartında "Google" / "E-posta" olarak görünür.
--
-- Müşteri kaydı ile hesap arasındaki bağ (crm_customers.user_id, 0013) ve onu kuran users_crm_kaydi tetikleyicisi DEĞİŞMEZ.
-- Eski hesaplar için yöntem, hesap açılırken yazılan denetim kaydından alınır; Google kaydı olmayan hesap e-posta ile açılmıştır.
ALTER TABLE users ADD COLUMN signup_method TEXT NOT NULL DEFAULT 'email' CHECK (signup_method IN ('email', 'google'));
UPDATE users SET signup_method = 'google'
 WHERE EXISTS (SELECT 1 FROM audit_events a WHERE a.action = 'auth.register_google' AND a.target_type = 'user' AND CAST(a.target_id AS INTEGER) = users.id);
