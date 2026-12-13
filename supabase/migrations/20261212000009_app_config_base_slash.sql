-- DB-SEC-06: storage_public_base ต้องลงท้ายด้วย /
begin;

alter table public.app_config drop constraint if exists app_config_storage_base_slash;
alter table public.app_config
  add constraint app_config_storage_base_slash
  check (key <> 'storage_public_base' or value like '%/');

commit;
