alter table rooms add column if not exists swept_dust_ids text[] not null default '{}';
