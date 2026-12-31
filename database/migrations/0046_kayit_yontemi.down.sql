-- 0046 geri alma (yalnız geliştirme/test). Hesaplar ve müşteri kayıtları korunur; yalnız açılış yöntemi silinir.
ALTER TABLE users DROP COLUMN signup_method;
