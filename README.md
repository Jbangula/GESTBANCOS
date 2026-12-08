# GESTBANCOS

Consola web de gestão de movimentos bancários, relatórios e reconciliação.

## Acesso

Os utilizadores podem entrar com o email **ou** com o nome de utilizador definido pelo administrador. `Terminar sessão` invalida a sessão no servidor antes de limpar o token local e redireccionar; se o servidor não confirmar, a aplicação não apresenta uma falsa saída.

## Relatórios

Os relatórios ficam disponíveis na aplicação para consulta, edição e envio por email. Não existem exportações ou downloads em PDF/Excel.

## Desenvolvimento

```bash
npm install
npm run dev
```

O schema é aplicado pelas migrações em `migrations/`. A migração `0003_usernames.sql` adiciona e preenche usernames para contas existentes.
