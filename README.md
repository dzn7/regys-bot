# Bar do Regys - WhatsApp Bot

Bot de notificações e atendimento automático do Bar do Regys.

## Rodar local

```bash
npm install
npm run dev
```

## Produção com PM2

```bash
pm2 start ecosystem.config.cjs
pm2 logs bar-do-regys-bot
pm2 restart bar-do-regys-bot
```

## Configuração

O `.env` desta pasta aponta para o projeto Supabase `xlltztwojcajyfzmvyab`.

Variáveis principais:

```bash
PORT=3014
SESSION_ID=bar-do-regys
USE_SUPABASE_AUTH=true
NUMERO_LOJA=5586981671952
URL_SITE=https://bardoregys.vercel.app
```
