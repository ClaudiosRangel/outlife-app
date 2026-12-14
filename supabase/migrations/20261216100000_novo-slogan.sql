-- Novo slogan: "O que você viveu ninguém rouba" (substitui "Viver é diferente
-- de estar vivo"). Atualiza o texto da Home/boas-vindas guardado na
-- Administração (app_content 'home.slogan') SÓ se ainda for o slogan antigo,
-- para não apagar um texto que o admin tenha personalizado. Idempotente.
UPDATE public.app_content
SET value = '“A vida não é só trilhar.
O que você viveu
ninguém rouba.”'
WHERE key = 'home.slogan'
  AND lower(value) LIKE '%diferente%estar vivo%';
