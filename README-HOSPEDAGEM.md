# Leticia Beauty Academy — versão Cloudflare Pages + Supabase

Esta versão substitui o backend PHP/MySQL antigo por um Worker no Cloudflare Pages e usa o projeto Supabase já criado. O site público não recebe a chave `service_role`. A área administrativa usa uma credencial local separada (`leticia`) com hash PBKDF2 e sessão assinada em cookie `HttpOnly`, `Secure` e `SameSite=Strict`.

## Estrutura e rotas

- `/` — site institucional e formulário público.
- `/admin/` — login administrativo.
- `/admin/painel` — painel protegido de agendamentos.
- `/admin/setup.html` — configuração inicial, antes de existir o usuário local.
- `/admin/recovery.html` — redefinição manual protegida por token temporário do Cloudflare.
- `/_worker.js` — API e roteamento do Cloudflare Pages.

## O banco Supabase esperado

O projeto deve conter:

- `public.procedimentos(id, nome_procedimento, ativo)`.
- `public.agendamentos(id, nome_cliente, contato_cliente, procedimento_id, horario_marcado, status_agendamento, criado_em)`.
- Chave estrangeira `agendamentos.procedimento_id -> procedimentos.id`.
- RLS e políticas de leitura pública apenas para procedimentos ativos e inserção pública validada em agendamentos, conforme o SQL configurado anteriormente.

O painel lê e atualiza agendamentos pelo servidor usando `SUPABASE_SERVICE_ROLE_KEY`. Essa chave é secreta e nunca deve ser colocada em arquivos JavaScript, HTML ou no GitHub.

## Configuração obrigatória no Cloudflare

1. Crie um projeto Cloudflare Pages conectado ao repositório GitHub que contém o conteúdo desta pasta.
2. Configure Framework preset `None`, sem comando de build, e diretório de saída `.`.
3. Em Settings → Bindings, adicione uma KV namespace binding com variável `ADMIN_KV`. Crie uma namespace nova, por exemplo `leticia-admin-kv`.
4. Em Settings → Variables and Secrets, configure:
   - `SUPABASE_URL` = URL do projeto Supabase (`https://...supabase.co`).
   - `SUPABASE_ANON_KEY` = chave pública/anon do projeto.
   - `SUPABASE_SERVICE_ROLE_KEY` = chave secreta `service_role` do projeto. Marque como Secret. Nunca a envie em conversa nem a coloque no GitHub.
   - `SESSION_SECRET` = uma string aleatória longa (mínimo recomendado 32 bytes aleatórios).
   - `SITE_ORIGIN` = origem exata do site publicado, por exemplo `https://seu-projeto.pages.dev`, sem barra no final. Para testar mais de uma origem, separe-as por vírgula.
5. Salve e faça um novo deploy. O Worker exige `ADMIN_KV`, `SUPABASE_URL` e `SESSION_SECRET` para operar.

## Criar o login da Letícia (uma única vez)

1. No Cloudflare Pages → Settings → Variables and Secrets, crie temporariamente `ADMIN_SETUP_TOKEN` com uma string aleatória longa.
2. Faça novo deploy para disponibilizar o segredo ao Worker.
3. Abra `https://SEU-DOMINIO.pages.dev/admin/setup.html`.
4. Informe o mesmo token temporário e crie uma senha forte com pelo menos 12 caracteres para a Letícia. O usuário é fixo: `leticia`.
5. Depois que a tela confirmar a criação, remova `ADMIN_SETUP_TOKEN` das variáveis/secrets e faça novo deploy.
6. A Letícia passa a entrar em `https://SEU-DOMINIO.pages.dev/admin/`.

## Recuperação da senha administrativa

A senha local da Letícia não é a senha da conta Supabase Auth. Este projeto não envia e-mail automático de recuperação. Para redefinir a senha, o responsável pelo Cloudflare deve criar temporariamente o segredo `ADMIN_RESET_TOKEN`, fazer deploy, abrir `/admin/recovery.html`, informar o token e definir uma senha nova. Em seguida, deve remover `ADMIN_RESET_TOKEN` e fazer novo deploy. O seu e-mail pode ser usado como contato de recuperação do projeto, mas o fluxo de e-mail automatizado ainda não está implementado.

## Testes realizados e limitações

- Verificação sintática de todos os arquivos JavaScript com Node.js.
- Revisão estática das rotas, validação dos dados, hash de senha, sessão, consultas e atualização de status.
- O teste real de ponta a ponta depende de configurar os secrets, o binding KV e publicar no domínio Cloudflare; sem isso não é possível validar a comunicação real com o Supabase nem prometer ausência absoluta de bugs.

## Observações

- Horários recebidos do formulário são interpretados como horário de Brasília (UTC−3) e armazenados em UTC no Supabase.
- O sistema registra solicitações como `Pendente`; não confirma disponibilidade automaticamente.
- A tela de login mantém a identidade visual original, mas o código PHP foi removido porque Cloudflare Pages não executa PHP.
- O limite de tentativas de login usa KV por endereço IP; KV tem consistência eventual, portanto não substitui um serviço dedicado de proteção contra ataques volumétricos.
