-- The broom: dust grows from the last time the owner finished sweeping. Old rooms start clean and keep
-- any everyday junk they already had (the server shows it as sweepable dust); new rooms record the
-- moment they were made, in personalRoomFor.
alter table rooms add column if not exists last_swept_at timestamptz;
update rooms set last_swept_at = now() where last_swept_at is null;
