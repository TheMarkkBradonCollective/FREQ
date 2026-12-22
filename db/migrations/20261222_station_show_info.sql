-- Show details published by Studio so the public station page can show them.
alter table stations add column if not exists show_title text;
alter table stations add column if not exists show_description text;
alter table stations add column if not exists artwork_url text;
