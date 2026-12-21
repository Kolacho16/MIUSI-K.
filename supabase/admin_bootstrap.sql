-- Ejecutar DESPUÉS de crear la cuenta de administrador en Auth > Users.
-- Este script solo registra como administrador el correo administrativo autorizado.
insert into public.app_admins (user_id, email)
select id, email from auth.users
where lower(email) = lower('gabrielrozotorrijos@gmail.com')
on conflict (user_id) do update set email = excluded.email;

-- Verificación: debe devolver una fila con el correo administrativo.
select a.email, a.user_id from public.app_admins a
where lower(a.email) = lower('gabrielrozotorrijos@gmail.com');
