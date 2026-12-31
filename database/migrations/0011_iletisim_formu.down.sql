-- 0011 geri alma (yalnız geliştirme/test). İletişim formundan gelen mesajlar ve e-posta işleri SİLİNİR;
-- önce yedek alın (npm run db:backup). Diğer tablolar etkilenmez.

DROP TABLE contact_email_jobs;
DROP TABLE contact_messages;
