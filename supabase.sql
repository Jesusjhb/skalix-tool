-- Overlays online de Skalix: se corre UNA vez en el SQL Editor del proyecto de Supabase.
--
-- Los overlays escuchan canales privados "o-<id>". Esta politica les deja
-- RECIBIR mensajes de esos canales con la clave anon. No hay politica de
-- INSERT, asi que con la clave anon nadie puede MANDAR: solo el servidor
-- (api/publicar.js, con la clave service_role) puede.
create policy "overlays de skalix pueden escuchar"
on realtime.messages
for select
to anon
using ( realtime.topic() like 'o-%' );
