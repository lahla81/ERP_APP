CREATE TABLE IF NOT EXISTS company_settings (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    company_name VARCHAR(200) NOT NULL DEFAULT '',
    commercial_name VARCHAR(200) DEFAULT '',
    logo_url TEXT DEFAULT '',
    phone VARCHAR(60) DEFAULT '',
    secondary_phone VARCHAR(60) DEFAULT '',
    whatsapp VARCHAR(200) DEFAULT '',
    email VARCHAR(150) DEFAULT '',
    website VARCHAR(255) DEFAULT '',
    address TEXT DEFAULT '',
    city VARCHAR(100) DEFAULT '',
    google_maps_url TEXT DEFAULT '',
    facebook_url TEXT DEFAULT '',
    instagram_url TEXT DEFAULT '',
    tiktok_url TEXT DEFAULT '',
    youtube_url TEXT DEFAULT '',
    twitter_url TEXT DEFAULT '',
    other_social TEXT DEFAULT '',
    tax_number VARCHAR(100) DEFAULT '',
    commercial_register VARCHAR(100) DEFAULT '',
    currency VARCHAR(20) NOT NULL DEFAULT 'ج.م',
    working_hours VARCHAR(200) DEFAULT '',
    payment_notes TEXT DEFAULT '',
    receipt_header TEXT DEFAULT '',
    receipt_footer TEXT DEFAULT '',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO company_settings (
    id, company_name, phone, secondary_phone, whatsapp, website, city,
    currency, payment_notes, receipt_footer
)
VALUES (
    1, 'هيلثي دمنهور', '01010433229', '0453289677', 'https://wa.me/201010433229',
    'https://healthydam.com', 'دمنهور', 'ج.م', 'متاح دفع بالفيزا',
    'شكراً لتسوقكم من هيلثي دمنهور'
)
ON CONFLICT (id) DO NOTHING;

SELECT * FROM company_settings;