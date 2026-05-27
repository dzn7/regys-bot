/**
 * Respostas Automáticas - Bar do Regys WhatsApp Bot
 * 
 * Responde APENAS a palavras-chave específicas sobre produtos.
 * Horário de funcionamento, PIX e timezone vêm do Supabase (configuracoes_loja).
 * Sempre inclui o link do site.
 */

import { supabase } from './supabase.js'
import { responderConsultaCardapio } from './cardapio.js'

const LINK_SITE = process.env.URL_SITE || 'https://bardoregys.vercel.app'
const NOME_LOJA = 'Bar do Regys'

// Cache de configurações (recarregado a cada 5 minutos)
let configuracoesLoja = null
let ultimaAtualizacaoConfig = null
const INTERVALO_CACHE_CONFIG_MS = 5 * 60 * 1000

// Anti-spam: 2 minutos entre respostas por número
const ultimasRespostas = new Map()
const INTERVALO_MINIMO_RESPOSTA_MS = 2 * 60 * 1000

/**
 * Obtém horário atual usando a timezone configurada no Supabase (IANA)
 * Fallback: America/Fortaleza (UTC-3)
 */
function obterHorarioAtual() {
  const timezone = configuracoesLoja?.bot_timezone || 'America/Fortaleza'

  try {
    const formatter = new Intl.DateTimeFormat('pt-BR', {
      timeZone: timezone,
      hour: 'numeric',
      minute: 'numeric',
      hour12: false
    })

    const partes = formatter.formatToParts(new Date())
    const hora = parseInt(partes.find(p => p.type === 'hour')?.value || '0', 10)
    const minutos = parseInt(partes.find(p => p.type === 'minute')?.value || '0', 10)

    return {
      hora,
      minutos,
      totalMinutos: hora * 60 + minutos
    }
  } catch (erro) {
    // Fallback manual para UTC-3
    const agora = new Date()
    const utcTime = agora.getTime() + (agora.getTimezoneOffset() * 60000)
    const brasilTime = new Date(utcTime + (-3 * 60 * 60 * 1000))

    return {
      hora: brasilTime.getHours(),
      minutos: brasilTime.getMinutes(),
      totalMinutos: brasilTime.getHours() * 60 + brasilTime.getMinutes()
    }
  }
}

/**
 * Retorna se a loja está no horário de funcionamento
 * Lê horario_abertura e horario_fechamento do Supabase
 */
function estaNoHorario() {
  const aberturaStr = configuracoesLoja?.horario_abertura || '18:00'
  const fechamentoStr = configuracoesLoja?.horario_fechamento || '23:00'

  const [horaAb, minAb] = aberturaStr.split(':').map(Number)
  const [horaFe, minFe] = fechamentoStr.split(':').map(Number)

  const abertura = horaAb * 60 + (minAb || 0)
  const fechamento = horaFe * 60 + (minFe || 0)

  const { totalMinutos } = obterHorarioAtual()

  // Suporta horário que cruza meia-noite (ex: 18:00 às 02:00)
  if (fechamento < abertura) {
    return totalMinutos >= abertura || totalMinutos < fechamento
  }

  return totalMinutos >= abertura && totalMinutos < fechamento
}

/**
 * Saudação baseada no horário
 */
function obterSaudacao() {
  const { hora } = obterHorarioAtual()
  if (hora >= 5 && hora < 12) return 'Bom dia'
  if (hora >= 12 && hora < 18) return 'Boa tarde'
  return 'Boa noite'
}

/**
 * Carrega configurações da loja (com cache)
 */
async function carregarConfiguracoesLoja() {
  const agora = Date.now()

  if (configuracoesLoja && ultimaAtualizacaoConfig && (agora - ultimaAtualizacaoConfig) < INTERVALO_CACHE_CONFIG_MS) {
    return configuracoesLoja
  }

  try {
    const { data, error } = await supabase
      .from('configuracoes_loja')
      .select('chave, valor')

    if (error) {
      console.error('[RESPOSTAS] Erro ao carregar configurações:', error.message)
      return configuracoesLoja || {}
    }

    configuracoesLoja = {}
    for (const item of data || []) {
      configuracoesLoja[item.chave] = item.valor
    }

    ultimaAtualizacaoConfig = agora
    return configuracoesLoja
  } catch (erro) {
    console.error('[RESPOSTAS] Erro ao carregar configurações:', erro.message)
    return configuracoesLoja || {}
  }
}

/**
 * Anti-spam: verifica se pode responder (2 min entre respostas)
 */
function podeResponder(numeroRemetente) {
  const agora = Date.now()
  const ultimaResposta = ultimasRespostas.get(numeroRemetente)

  if (ultimaResposta && (agora - ultimaResposta) < INTERVALO_MINIMO_RESPOSTA_MS) {
    return false
  }

  return true
}

/**
 * Registra que uma resposta foi enviada (só chamar quando de fato responder)
 */
function registrarResposta(numeroRemetente) {
  const agora = Date.now()
  ultimasRespostas.set(numeroRemetente, agora)

  // Limpa entradas com mais de 1 hora
  for (const [numero, tempo] of ultimasRespostas.entries()) {
    if (agora - tempo > 60 * 60 * 1000) {
      ultimasRespostas.delete(numero)
    }
  }
}

/**
 * Normaliza texto removendo acentos, pontuação e convertendo para minúsculo
 */
function normalizarTexto(texto) {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, '')
    .trim()
}

/**
 * Detecta intenção da mensagem.
 * Retorna intenção operacional do atendimento.
 */
function detectarIntencao(mensagem) {
  const texto = normalizarTexto(mensagem)

  const termosSaudacao = [
    'boa noite', 'boa tarde', 'bom dia', 'boa madrugada',
    'oi', 'ola', 'hey', 'eae', 'e ai', 'fala',
    'salve', 'hello', 'hi', 'oie', 'oii', 'oiii',
    'boa', 'bao', 'blz', 'beleza', 'tudo bem',
    'tudo bom', 'como vai', 'opa', 'opaa'
  ]

  const termosPix = [
    'pix', 'chave pix', 'chave do pix', 'qual o pix', 'qual pix',
    'manda o pix', 'manda pix', 'envia o pix', 'envia pix',
    'passa o pix', 'passa pix', 'me passa o pix',
    'forma de pagamento', 'formas de pagamento', 'como pagar',
    'como pago', 'como faco pra pagar', 'como eu pago',
    'pagamento', 'transferencia', 'transferir'
  ]

  const termosHorario = [
    'horario', 'horarios', 'que horas abre', 'que horas fecha',
    'ta aberto', 'esta aberto', 'aberto', 'fechado',
    'que horas', 'funciona ate', 'abre que horas',
    'hora de funcionar', 'funcionamento'
  ]

  const termosPedido = [
    'quero pedir', 'quero fazer pedido', 'fazer pedido',
    'como faco pedido', 'como pedir', 'como faz pra pedir',
    'aceita pedido', 'pedido', 'menu', 'site'
  ]

  const termosEntrega = [
    'entrega', 'delivery', 'entregam', 'taxa de entrega',
    'taxa entrega', 'frete', 'entregam aqui', 'entrega no',
    'vocês entregam', 'voces entregam', 'faz entrega'
  ]

  const termosCardapio = [
    'cardapio', 'menu', 'produto', 'produtos',
    'refeicao', 'refeicoes', 'churrasco', 'carne de sol', 'picanha',
    'tira gosto', 'tiragosto', 'petisco', 'petiscos', 'porcao', 'porcoes',
    'espeto', 'espetinho', 'espetinhos',
    'pizza', 'pizzas', 'pizza doce', 'pizzas doces',
    'bebida', 'bebidas', 'cerveja', 'cervejas', 'drink', 'drinks',
    'suco', 'sucos', 'sobremesa', 'sobremesas'
  ]

  if (termosPix.some(t => texto.includes(t))) {
    return 'pix'
  }

  if (termosHorario.some(t => texto.includes(t))) {
    return 'horario'
  }

  if (termosPedido.some(t => texto.includes(t))) {
    return 'pedido'
  }

  if (termosEntrega.some(t => texto.includes(t))) {
    return 'entrega'
  }

  if (/^(tem|vende|vendem|quanto|preco|valor|quero|queria|manda|me ve|me vê)\b/.test(texto)) {
    return 'consulta_cardapio'
  }

  if (termosCardapio.some(t => texto.includes(t))) {
    return 'consulta_cardapio'
  }

  // Saudação por último (palavras mais genéricas)
  if (termosSaudacao.some(t => texto === t || texto.startsWith(t + ' ') || texto.endsWith(' ' + t))) {
    return 'saudacao'
  }

  return null
}

/**
 * Verifica se a loja está aberta consultando configuracoes_loja no Supabase
 * A chave 'loja_fechada' é controlada pelo admin (ControleStatusLoja)
 */
async function verificarLojaAbertaSupabase() {
  try {
    const config = await carregarConfiguracoesLoja()

    // Se o admin fechou a loja manualmente, respeita
    if (config.loja_fechada === 'true') {
      return false
    }

    return true
  } catch (erro) {
    // Em caso de erro, usa o horário como fallback
    return estaNoHorario()
  }
}

/**
 * Gera resposta de saudação com link do site
 */
async function gerarRespostaSaudacao() {
  const saudacao = obterSaudacao()
  const lojaAberta = await verificarLojaAbertaSupabase()

  if (!lojaAberta) {
    return `${saudacao}! 👋

Obrigado por entrar em contato com *${NOME_LOJA}*.

No momento estamos *fechados*, mas você pode conferir nosso cardápio completo:
${LINK_SITE}

Voltamos em breve! 😉`
  }

  return `${saudacao}! 👋

Obrigado por entrar em contato com *${NOME_LOJA}*.

Estamos abertos! Confira nosso cardápio e faça seu pedido:
${LINK_SITE}

Temos refeições, tira gosto, espetinhos, pizzas, bebidas e drinks.`
}

/**
 * Gera resposta com dados do PIX (lê do Supabase)
 */
function gerarRespostaPix() {
  const saudacao = obterSaudacao()

  const pixChave = configuracoesLoja?.pix_chave || '61.912.221/0001-93'
  const pixTipo = configuracoesLoja?.pix_tipo_chave || 'CNPJ'
  const pixNome = configuracoesLoja?.pix_nome || 'A DEFINIR'
  const pixBanco = configuracoesLoja?.pix_banco || 'A DEFINIR'

  // Retorna array: primeira msg com info, segunda msg só com a chave para facilitar cópia
  return [
    `${saudacao}! 💰

Segue nossa chave *PIX* para pagamento:

*Chave (${pixTipo}):* ${pixChave}
*Nome:* ${pixNome}
*Banco:* ${pixBanco}

A chave está na próxima mensagem, é só copiar! 👇`,
    pixChave
  ]
}

/**
 * Gera resposta sobre horário de funcionamento
 */
async function gerarRespostaHorario() {
  const saudacao = obterSaudacao()
  const lojaAberta = await verificarLojaAbertaSupabase()

  const statusAtual = lojaAberta ? '✅ *Estamos abertos agora!*' : '🔴 *Estamos fechados no momento*'
  const horarioAbertura = configuracoesLoja?.horario_abertura || '18:00'
  const horarioFechamento = configuracoesLoja?.horario_fechamento || '23:00'

  return `${saudacao}! ⏰

${statusAtual}

*Nosso horário:*
🍖 *Funcionamento:* ${horarioAbertura} às ${horarioFechamento}

Confira o cardápio:
${LINK_SITE}`
}

/**
 * Gera resposta sobre como fazer pedido
 */
async function gerarRespostaPedido() {
  const saudacao = obterSaudacao()
  const lojaAberta = await verificarLojaAbertaSupabase()

  if (!lojaAberta) {
    return `${saudacao}! 📋

No momento estamos *fechados*, mas quando abrirmos você pode pedir direto pelo site:
${LINK_SITE}

É rápido e fácil! 😉`
  }

  return `${saudacao}! 📋

Para fazer seu pedido é muito simples! Acesse nosso site:
${LINK_SITE}

Lá você encontra todo o cardápio, escolhe os itens e finaliza o pedido.

Aceitamos *PIX, cartão e dinheiro*! 💰`
}

/**
 * Gera resposta sobre entregas
 */
function gerarRespostaEntrega() {
  const saudacao = obterSaudacao()

  return `${saudacao}! 🛵

Sim, fazemos *delivery*! A taxa de entrega varia conforme o bairro.

Acesse nosso site para ver os bairros atendidos e fazer seu pedido:
${LINK_SITE}

Também temos *retirada no balcão* e *consumo no local*.`
}

/**
 * Gera resposta sobre cardápio (curta e direta)
 */
function gerarRespostaCardapio(aberto) {
  const saudacao = obterSaudacao()

  if (aberto) {
    return `${saudacao}!

Estamos abertos. Nosso cardápio tem refeições, tira gosto, espetinhos, pizzas, sobremesas, bebidas e drinks.

Veja o cardápio e peça pelo site:
${LINK_SITE}`
  }

  return `${saudacao}!

Estamos fechados no momento, mas você pode ver o cardápio completo pelo site.

Confira nosso cardápio:
${LINK_SITE}`
}

/**
 * Processa mensagem recebida e retorna resposta para palavras-chave reconhecidas.
 * Retorna null para qualquer outra mensagem (não responde).
 */
export async function processarMensagemRecebida(mensagem, numeroRemetente) {
  // Garante que as configurações estão carregadas
  await carregarConfiguracoesLoja()

  // Verifica se o bot está ativo (flag bot_ativo no Supabase)
  const botAtivo = configuracoesLoja?.bot_ativo !== 'false'
  if (!botAtivo) {
    return null
  }

  const intencao = detectarIntencao(mensagem)

  // Só responde se a mensagem tiver uma intenção reconhecida
  if (!intencao) {
    return null
  }

  // Anti-spam: verifica DEPOIS de detectar intenção (não bloqueia por msgs sem keyword)
  // PIX nunca é bloqueado — é informação crítica para pagamento
  if (intencao !== 'pix' && !podeResponder(numeroRemetente)) {
    console.log(`[RESPOSTAS] Anti-spam: ignorando ${numeroRemetente}`)
    return null
  }

  // Registra resposta APENAS quando vai de fato responder
  registrarResposta(numeroRemetente)

  const aberto = estaNoHorario()
  console.log(`[RESPOSTAS] Intenção: ${intencao} | Aberto: ${aberto} | De: ${numeroRemetente}`)

  switch (intencao) {
    case 'saudacao':
      return await gerarRespostaSaudacao()
    case 'pix':
      return gerarRespostaPix()
    case 'horario':
      return await gerarRespostaHorario()
    case 'pedido':
      return await gerarRespostaPedido()
    case 'entrega':
      return gerarRespostaEntrega()
    case 'consulta_cardapio': {
      const respostaCardapio = await responderConsultaCardapio(mensagem)
      return respostaCardapio || gerarRespostaCardapio(aberto)
    }
    default:
      return null
  }
}

export function resetarAntiSpam(numero) {
  if (numero) {
    ultimasRespostas.delete(numero)
  } else {
    ultimasRespostas.clear()
  }
}

export async function atualizarConfiguracoes() {
  ultimaAtualizacaoConfig = null
  return await carregarConfiguracoesLoja()
}

export function verificarLojaAberta() {
  return estaNoHorario()
}

export default {
  processarMensagemRecebida,
  resetarAntiSpam,
  atualizarConfiguracoes,
  obterSaudacao,
  verificarLojaAberta
}
