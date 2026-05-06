# Guia de Deploy Gratuito — BTMPage

Este guia explica como hospedar o BTMPage completamente de graça fora do Replit usando:

| Serviço | Uso | Limite gratuito |
|---------|-----|-----------------|
| **Render.com** | Backend Node.js + Frontend | 750 h/mês, sem expirar |
| **Neon.tech** | PostgreSQL | 0,5 GB, sem expirar |
| **Cloudflare R2** | Upload de arquivos | 10 GB, 1M req/mês |

---

## 1. Banco de Dados — Neon

1. Crie uma conta em https://neon.tech
2. Crie um novo projeto (ex: `btmpage`)
3. Copie a **Connection string** no formato:
   ```
   postgresql://user:password@ep-xxx.us-east-1.aws.neon.tech/neondb?sslmode=require
   ```
4. Guarde essa string — será usada como `DATABASE_URL`

---

## 2. Armazenamento de Arquivos — Cloudflare R2

1. Crie uma conta em https://cloudflare.com
2. No painel, vá em **R2 Object Storage** → **Create bucket**
3. Nomeie o bucket (ex: `btmpage-uploads`)
4. Vá em **Manage R2 API tokens** → **Create API token**
   - Permissões: **Object Read & Write**
   - Escopo: o bucket criado
5. Salve:
   - **Access Key ID** → `S3_ACCESS_KEY_ID`
   - **Secret Access Key** → `S3_SECRET_ACCESS_KEY`
   - **Account ID** (no painel principal) → monta o endpoint:
     ```
     S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
     ```
6. No bucket, ative **Public access** (opcional — para servir arquivos diretamente via CDN sem passar pelo backend)

---

## 3. Código — Preparar para Deploy

### 3a. Coloque o código no GitHub
```bash
git init
git add .
git commit -m "Initial commit"
gh repo create btmpage --public --push
# ou: git remote add origin https://github.com/seu-usuario/btmpage.git && git push
```

### 3b. Build do frontend
No Render, o build vai rodar automaticamente. Mas teste localmente:
```bash
pnpm --filter @workspace/web run build
```
O output vai para `artifacts/web/dist/`.

---

## 4. Backend — Render.com (Web Service)

1. Acesse https://render.com e crie uma conta
2. **New → Web Service** → conecte seu repositório GitHub
3. Configure:
   - **Root Directory**: `artifacts/api-server`
   - **Build Command**: `pnpm install && pnpm run build`
   - **Start Command**: `pnpm run start`
   - **Instance Type**: Free
4. **Environment Variables** — adicione todas as variáveis do `.env.example`:
   ```
   DATABASE_URL       = postgresql://... (do Neon)
   SESSION_SECRET     = uma-string-aleatoria-longa
   S3_ENDPOINT        = https://<account-id>.r2.cloudflarestorage.com
   S3_REGION          = auto
   S3_BUCKET          = btmpage-uploads
   S3_ACCESS_KEY_ID   = (do R2)
   S3_SECRET_ACCESS_KEY = (do R2)
   NODE_ENV           = production
   PORT               = 10000
   ```
5. Clique em **Create Web Service**
6. Aguarde o deploy. A URL será algo como `https://btmpage-api.onrender.com`

> ⚠️ No plano gratuito do Render, o serviço **dorme após 15 min sem tráfego** e leva ~30 seg para acordar no primeiro acesso. Para evitar isso, use um serviço como UptimeRobot para fazer ping a cada 10 min (gratuito).

---

## 5. Frontend — Render.com (Static Site)

1. **New → Static Site** → conecte o mesmo repositório
2. Configure:
   - **Root Directory**: `artifacts/web`
   - **Build Command**: `pnpm install && pnpm run build`
   - **Publish Directory**: `dist`
3. **Environment Variables** (para Vite):
   ```
   VITE_API_BASE_URL = https://btmpage-api.onrender.com
   ```
4. No arquivo `artifacts/web/vite.config.ts`, certifique-se que a variável `VITE_API_BASE_URL` é usada como base para chamadas de API em produção.
5. Clique em **Create Static Site**
6. A URL será algo como `https://btmpage.onrender.com`

> Alternativa: servir o frontend como arquivos estáticos pelo próprio backend Express (mais simples, uma única URL). Ver seção abaixo.

---

## 5b. Alternativa — Servir frontend pelo backend (1 URL só)

No `artifacts/api-server/src/index.ts`, adicione após os middlewares:
```typescript
import { join } from "path";
import { existsSync } from "fs";

// Serve React app in production
if (process.env.NODE_ENV === "production") {
  const distPath = join(__dirname, "../../web/dist");
  if (existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(join(distPath, "index.html"));
    });
  }
}
```

Build command no Render:
```
pnpm install && pnpm --filter @workspace/web run build && pnpm --filter @workspace/api-server run build
```

---

## 6. Migração do Banco de Dados

Após o deploy, rode as migrations para criar as tabelas:
```bash
DATABASE_URL="postgresql://..." pnpm --filter @workspace/db run push
```

Ou configure um **one-off job** no Render para rodar isso automaticamente.

---

## 7. Variáveis de Ambiente — Resumo

| Variável | Onde pegar |
|----------|-----------|
| `DATABASE_URL` | Neon.tech → Connection string |
| `SESSION_SECRET` | Gere com: `openssl rand -hex 32` |
| `S3_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `S3_REGION` | `auto` (para R2) ou `us-east-1` (para AWS) |
| `S3_BUCKET` | Nome do bucket no R2 |
| `S3_ACCESS_KEY_ID` | R2 API Token → Access Key ID |
| `S3_SECRET_ACCESS_KEY` | R2 API Token → Secret Access Key |
| `NODE_ENV` | `production` |
| `PORT` | `10000` (Render) |

---

## Alternativas de Backend (todos gratuitos)

| Serviço | Pro | Contra |
|---------|-----|--------|
| **Render** | Fácil, sem cartão | Dorme após 15min |
| **Railway** | Não dorme, $5 crédito/mês | Precisa de cartão |
| **Fly.io** | Não dorme, 3 VMs grátis | Configuração mais complexa |
| **Koyeb** | Sem sleep, sem cartão | Instância menor |
