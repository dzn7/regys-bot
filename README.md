# 🍔 Top Lanches - WhatsApp Bot

Bot de notificações automáticas para pedidos via WhatsApp usando Baileys v7.

## Funcionalidades

- ✅ Notificação automática de novos pedidos para a loja
- ✅ Confirmação de pedido enviada ao cliente
- ✅ Notificação para entregadores (verifica cadastro no Supabase)
- ✅ Localização para retirada incluída nas mensagens
- ✅ Sessão persistida no Supabase
- ✅ API REST para monitoramento
- ✅ Gerenciamento com PM2
- ✅ App desktop de impressão em Electron (`impressao-electron/`)

## App Desktop de Impressão

O diretório `impressao-electron/` contém o app desktop de impressão do Top Lanches.

### Recursos principais

- Escuta `fila_impressao` em realtime (com polling de segurança).
- Identifica impressoras instaladas.
- Imprime automaticamente pedidos completos e eventos de `itens_novos`.
- Permite impressão manual e reimpressão pela interface.
- Build Windows via GitHub Actions.

### Execução local

```bash
cd impressao-electron
npm install
npm run dev
```

### Empacotamento

```bash
cd impressao-electron
npm run empacotar:win
```

## Requisitos

- Node.js 20+
- Conta no Supabase (Top Lanches)
- Oracle Cloud Free Tier (ou outro servidor)

---

## 🚀 Deploy no Oracle Cloud Free Tier

### Passo 1: Criar Conta Oracle Cloud

1. Acesse: https://www.oracle.com/cloud/free/
2. Clique em "Start for free"
3. Preencha seus dados (precisa de cartão de crédito, mas **não cobra**)
4. Selecione a região **Brazil East (São Paulo)**
5. Aguarde a ativação (pode demorar alguns minutos)

### Passo 2: Criar Instância VM (Always Free)

1. No console Oracle Cloud, vá em **Compute > Instances**
2. Clique em **Create instance**
3. Configure:
   - **Name:** `top-lanches-bot`
   - **Image:** Ubuntu 22.04 (ou mais recente)
   - **Shape:** VM.Standard.E2.1.Micro (Always Free)
   - **Networking:** Criar nova VCN ou usar existente
   - **Add SSH keys:** Gere um par de chaves ou faça upload da sua

4. Clique em **Create**
5. Aguarde a instância ficar **Running**
6. Anote o **Public IP Address**

### Passo 3: Configurar Firewall (Security List)

1. Na página da instância, clique em **Subnet** > **Security Lists**
2. Clique na Security List padrão
3. Adicione **Ingress Rule**:
   - Source CIDR: `0.0.0.0/0`
   - Destination Port Range: `3000`
   - Description: Bot WhatsApp API

4. Adicione também a porta `22` (SSH) se não existir

### Passo 4: Conectar via SSH

```bash
# No seu terminal local
ssh -i /caminho/para/sua_chave.key ubuntu@SEU_IP_PUBLICO
```

### Passo 5: Instalar Node.js 20 e PM2

```bash
# Atualizar sistema
sudo apt update && sudo apt upgrade -y

# Instalar Node.js 20 via NodeSource
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verificar instalação
node -v  # Deve mostrar v20.x.x
npm -v

# Instalar PM2 globalmente
sudo npm install -g pm2

# Verificar PM2
pm2 -v
```

### Passo 6: Clonar e Configurar o Bot

```bash
# Criar diretório para o bot
mkdir -p ~/apps
cd ~/apps

# Clonar o repositório (ou fazer upload dos arquivos)
# Opção 1: Git
git clone https://github.com/seu-usuario/top-lanches-bot.git
cd top-lanches-bot

# Opção 2: Upload via SCP (do seu computador local)
# scp -i sua_chave.key -r ./top-lanches-bot ubuntu@SEU_IP:~/apps/

# Instalar dependências
npm install

# Criar arquivo .env
cp .env.example .env
nano .env
```

### Passo 7: Configurar .env

```bash
# Edite o arquivo .env com suas credenciais
nano .env
```

Conteúdo do `.env`:
```env
SUPABASE_URL=https://gqfhxmobzwkoyemqtgcf.supabase.co
SUPABASE_ANON_KEY=sua_anon_key_aqui

PORT=3000
LOG_LEVEL=info
SESSION_ID=top-lanches
USE_SUPABASE_AUTH=true
NUMERO_LOJA=5586981480835
```

### Passo 8: Criar Diretório de Logs

```bash
mkdir -p logs
```

### Passo 9: Iniciar com PM2

```bash
# Iniciar o bot
pm2 start ecosystem.config.cjs

# Verificar status
pm2 status

# Ver logs em tempo real
pm2 logs top-lanches-bot

# Salvar lista de processos
pm2 save

# Configurar início automático no boot
pm2 startup
# Execute o comando que o PM2 mostrar (sudo env PATH=...)
pm2 save
```

### Passo 10: Escanear QR Code

1. Acesse no navegador: `http://SEU_IP_PUBLICO:3000/qr`
2. Ou veja nos logs: `pm2 logs top-lanches-bot`
3. Escaneie o QR Code com o WhatsApp
4. Aguarde a conexão ser estabelecida

### Passo 11: Verificar Status

```bash
# Via curl
curl http://localhost:3000/status

# Ou no navegador
# http://SEU_IP_PUBLICO:3000/status
```

---

## 📋 Comandos PM2 Úteis

```bash
# Status dos processos
pm2 status

# Logs em tempo real
pm2 logs top-lanches-bot

# Reiniciar bot
pm2 restart top-lanches-bot

# Parar bot
pm2 stop top-lanches-bot

# Remover bot da lista
pm2 delete top-lanches-bot

# Dashboard de monitoramento
pm2 monit

# Informações detalhadas
pm2 show top-lanches-bot

# Limpar logs
pm2 flush
```

---

## 🔧 API Endpoints

| Método | Endpoint | Descrição |
|--------|----------|-----------|
| GET | `/` | Health check |
| GET | `/status` | Status da conexão e estatísticas |
| GET | `/qr` | QR Code para conexão |
| POST | `/enviar` | Enviar mensagem manual |
| POST | `/atualizar-entregadores` | Atualizar cache de entregadores |
| POST | `/desconectar` | Desconectar o bot |

### Exemplos

```bash
# Verificar status
curl http://localhost:3000/status

# Enviar mensagem
curl -X POST http://localhost:3000/enviar \
  -H "Content-Type: application/json" \
  -d '{"telefone": "86999999999", "mensagem": "Teste"}'

# Atualizar lista de entregadores
curl -X POST http://localhost:3000/atualizar-entregadores
```

---

## 🔄 Atualizar o Bot

```bash
cd ~/apps/top-lanches-bot

# Parar o bot
pm2 stop top-lanches-bot

# Atualizar código (se usar git)
git pull

# Reinstalar dependências (se necessário)
npm install

# Reiniciar
pm2 restart top-lanches-bot
```

---

## 🐛 Troubleshooting

### Bot não conecta
```bash
# Ver logs de erro
pm2 logs top-lanches-bot --err

# Limpar sessão e reconectar
curl -X POST http://localhost:3000/desconectar
pm2 restart top-lanches-bot
```

### Porta 3000 já em uso
```bash
# Verificar o que está usando a porta
sudo lsof -i :3000

# Matar processo se necessário
sudo kill -9 PID
```

### Problemas de memória
```bash
# Ver uso de memória
pm2 monit

# O PM2 reinicia automaticamente se passar de 500MB
```

### Firewall Oracle bloqueando
```bash
# No servidor Ubuntu, liberar porta
sudo iptables -I INPUT -p tcp --dport 3000 -j ACCEPT

# Salvar regras
sudo apt install iptables-persistent
sudo netfilter-persistent save
```

---

## 📍 Localização para Retirada

O bot inclui automaticamente a localização da Top Lanches nas mensagens de retirada:

- **Endereço:** A definir
- **Google Maps:** A definir

---

## 👥 Entregadores

Os entregadores são verificados automaticamente via Supabase:

1. Cadastre entregadores em `/admin/funcionarios`
2. Defina o tipo como "entregador"
3. Mantenha como "ativo"
4. Preencha o telefone corretamente

O bot carrega a lista de entregadores do banco e envia notificações para todos os ativos quando há pedidos de delivery.

---

## 📄 Licença

MIT - Top Lanches © 2026
