/**
 * Gerador de mensagens para o Bot WhatsApp do Bar do Regys
 * 
 * Todas as mensagens enviadas aos clientes, loja e entregadores
 */

// Configurações da loja
const CONFIG_LOJA = {
  nome: 'BAR DO REGYS',
  emoji: '🍖',
  slogan: 'Churrasco, pizzas e bebidas',
  localizacao: {
    rua: 'Av. Pedro Freitas, Centro, Matias Olímpio - PI',
    mapsLink: ''
  }
}

/**
 * Formata valor monetário
 */
export function formatarMoeda(valor) {
  if (!valor && valor !== 0) return 'R$ 0,00'
  return `R$ ${Number(valor).toFixed(2).replace('.', ',')}`
}

/**
 * Formata telefone para exibição
 * Converte 5586999999999 para (86) 99999-9999
 */
export function formatarTelefone(telefone) {
  if (!telefone) return 'Não informado'
  
  // Remove caracteres não numéricos
  const numeros = telefone.replace(/\D/g, '')
  
  // Remove o 55 do início se tiver
  const semPais = numeros.startsWith('55') ? numeros.slice(2) : numeros
  
  // Formata como (XX) XXXXX-XXXX
  if (semPais.length === 11) {
    return `(${semPais.slice(0, 2)}) ${semPais.slice(2, 7)}-${semPais.slice(7)}`
  } else if (semPais.length === 10) {
    return `(${semPais.slice(0, 2)}) ${semPais.slice(2, 6)}-${semPais.slice(6)}`
  }
  
  return telefone
}

/**
 * Formata adicionais de um item do pedido
 */
function formatarAdicionais(item) {
  const adicionais = item.item_adicionais || []
  if (adicionais.length === 0) return ''
  
  return adicionais.map(a => {
    const qtd = a.quantidade > 1 ? `${a.quantidade}x ` : ''
    return `      + ${qtd}${a.nome || a.nome_adicional} (${formatarMoeda(a.preco)})`
  }).join('\n')
}

function opcoesDoItem(item) {
  if (Array.isArray(item.opcoes_snapshot)) return item.opcoes_snapshot
  if (Array.isArray(item.options_snapshot)) return item.options_snapshot
  if (Array.isArray(item.opcoes)) return item.opcoes
  return []
}

function formatarOpcoesItem(item) {
  const opcoes = opcoesDoItem(item)
    .map((opcao) => ({
      grupo: String(opcao.grupo_nome || opcao.group_name || 'Opção').trim(),
      nome: String(opcao.opcao_nome || opcao.option_name || opcao.nome || '').trim(),
      preco: numeroSeguro(opcao.preco ?? opcao.price),
    }))
    .filter((opcao) => opcao.nome)

  if (opcoes.length === 0) return ''

  const porGrupo = new Map()
  for (const opcao of opcoes) {
    const grupo = opcao.grupo || 'Opção'
    const lista = porGrupo.get(grupo) || []
    lista.push(opcao)
    porGrupo.set(grupo, lista)
  }

  return [...porGrupo.entries()]
    .map(([grupo, lista]) => {
      const nomes = lista.map((opcao) => opcao.nome).join(' + ')
      const rotulo = grupo.toLowerCase().includes('sabor') ? 'Sabores' : grupo
      return `      • ${rotulo}: ${nomes}`
    })
    .join('\n')
}

function formatarLinhaItemPedido(item, { mostrarValor = true } = {}) {
  const quantidade = item.quantidade || item.quantity || 1
  const nome = item.nome_item || item.name || item.nome || 'Item'
  const preco = item.subtotal || item.preco_total || (item.preco_unitario * quantidade) || 0
  let linha = `   • ${quantidade}x ${nome}${mostrarValor ? ` - ${formatarMoeda(preco)}` : ''}`

  const opcoesTexto = formatarOpcoesItem(item)
  const adicionaisTexto = formatarAdicionais(item)

  if (opcoesTexto) linha += `\n${opcoesTexto}`
  if (adicionaisTexto) linha += `\n${adicionaisTexto}`
  if (item.observacoes) linha += `\n      📝 _${item.observacoes}_`

  return linha
}

function numeroSeguro(valor) {
  const numero = Number(valor)
  return Number.isFinite(numero) ? numero : 0
}

/**
 * Gera bloco textual de cupom aplicado no pedido.
 */
function formatarResumoCupom(pedido) {
  const codigoCupom = String(pedido.cupom_codigo || '').trim()
  const descontoCupom = numeroSeguro(pedido.desconto_cupom)
  const descontoFrete = numeroSeguro(pedido.desconto_frete)
  const descontoTotal = descontoCupom + descontoFrete

  if (!codigoCupom && descontoTotal <= 0) return ''

  let resumo = `\n*🏷️ Cupom aplicado:* ${codigoCupom || 'Promocional'}`

  if (descontoCupom > 0) {
    resumo += `\n*💸 Desconto do cupom:* -${formatarMoeda(descontoCupom)}`
  }

  if (descontoFrete > 0) {
    resumo += `\n*🚚 Desconto no frete:* -${formatarMoeda(descontoFrete)}`
  }

  if (descontoTotal > 0) {
    resumo += `\n*✨ Economia total:* ${formatarMoeda(descontoTotal)}`
  }

  return resumo
}

/**
 * Gera mensagem de pedido recebido (para a loja)
 */
export function gerarMensagemPedidoRecebido(pedido, opcoes = {}) {
  const itens = pedido.itens_pedido || pedido.items || []
  const listaItens = itens.map(item => formatarLinhaItemPedido(item)).join('\n')

  let tipoEntrega = '🏪 Retirada no balcão'
  let infoEntrega = ''
  
  if (pedido.tipo_entrega === 'entrega') {
    tipoEntrega = '🛵 Delivery'
    infoEntrega = `\n\n*📍 Endereço:*\n${pedido.endereco || 'Não informado'}${pedido.bairro ? `\n*Bairro:* ${pedido.bairro}` : ''}${pedido.complemento ? `\n*Complemento:* ${pedido.complemento}` : ''}${pedido.referencia ? `\n*Referência:* ${pedido.referencia}` : ''}`
  } else if (pedido.tipo_entrega === 'local' || pedido.mesa) {
    tipoEntrega = pedido.mesa ? `🍽️ Mesa ${pedido.mesa}` : '🍽️ Consumo no local'
  }

  const formaPagamento = traduzirFormaPagamento(pedido.forma_pagamento || pedido.payment_method)

  let infoTroco = ''
  if (pedido.troco_para && Number(pedido.troco_para) > 0) {
    if (Number(pedido.troco_para) > Number(pedido.total)) {
      const troco = Number(pedido.troco_para) - Number(pedido.total)
      infoTroco = `\n💵 *Troco para:* ${formatarMoeda(pedido.troco_para)} (troco: ${formatarMoeda(troco)})`
    } else {
      infoTroco = `\n💵 *Troco para:* ${formatarMoeda(pedido.troco_para)}`
    }
  }

  const infoCupom = formatarResumoCupom(pedido)

  return `${CONFIG_LOJA.emoji} *NOVO PEDIDO - ${CONFIG_LOJA.nome}* ${CONFIG_LOJA.emoji}

*Pedido #${pedido.numero_pedido || pedido.id?.slice(0, 8)}*

*👤 Cliente:* ${pedido.nome_cliente || pedido.customer_name || 'Cliente'}
${pedido.telefone ? `*📞 Telefone:* ${pedido.telefone}` : ''}

*📋 Itens:*
${listaItens}

*💰 Subtotal:* ${formatarMoeda(pedido.subtotal || pedido.total)}
${pedido.taxa_entrega ? `*🛵 Taxa de Entrega:* ${formatarMoeda(pedido.taxa_entrega)}` : ''}
${infoCupom}
*💰 TOTAL: ${formatarMoeda(pedido.total)}*

*📦 Tipo:* ${tipoEntrega}
*💳 Pagamento:* ${formaPagamento}${infoTroco}${infoEntrega}
${pedido.observacoes ? `\n*📝 Observações:* ${pedido.observacoes}` : ''}

⏱️ Tempo estimado: *${opcoes.tempoEntrega || '20-30'} minutos*`
}

/**
 * Gera mensagem de confirmação para o cliente
 */
export function gerarMensagemCliente(pedido, opcoes = {}) {
  const itens = pedido.itens_pedido || []
  const listaItens = itens.map(item => formatarLinhaItemPedido(item, { mostrarValor: false })).join('\n')

  let tipoEntrega = '🏪 Retirada no balcão'
  let infoEntregaCliente = ''
  
  if (pedido.tipo_entrega === 'entrega') {
    tipoEntrega = '🛵 Delivery'
    const partes = []
    if (pedido.endereco) partes.push(pedido.endereco)
    if (pedido.bairro) partes.push(`Bairro: ${pedido.bairro}`)
    if (pedido.complemento) partes.push(`Complemento: ${pedido.complemento}`)
    if (pedido.referencia) partes.push(`Referência: ${pedido.referencia}`)
    if (partes.length > 0) {
      infoEntregaCliente = `\n\n📍 *Entregar em:*\n${partes.join('\n')}`
    }
  } else if (pedido.tipo_entrega === 'local' || pedido.mesa) {
    tipoEntrega = pedido.mesa ? `🍽️ Mesa ${pedido.mesa}` : '🍽️ Consumo no local'
  } else if (pedido.tipo_entrega === 'retirada') {
    tipoEntrega = '🏪 Retirada no balcão'
    infoEntregaCliente = `\n\n📍 *Local de retirada:*\n${CONFIG_LOJA.localizacao.rua}\n🗺️ ${CONFIG_LOJA.localizacao.mapsLink}`
  }

  const total = pedido.total ? formatarMoeda(pedido.total) : ''
  const subtotal = pedido.subtotal ? formatarMoeda(pedido.subtotal) : ''
  const taxaEntrega = pedido.taxa_entrega && Number(pedido.taxa_entrega) > 0 ? formatarMoeda(pedido.taxa_entrega) : ''
  const infoCupom = formatarResumoCupom(pedido)
  const formaPagamento = traduzirFormaPagamento(pedido.forma_pagamento)

  let infoTrocoCliente = ''
  if (pedido.troco_para && Number(pedido.troco_para) > 0) {
    if (Number(pedido.troco_para) > Number(pedido.total)) {
      const troco = Number(pedido.troco_para) - Number(pedido.total)
      infoTrocoCliente = `\n*💵 Troco para:* ${formatarMoeda(pedido.troco_para)} (troco: ${formatarMoeda(troco)})`
    } else {
      infoTrocoCliente = `\n*💵 Troco para:* ${formatarMoeda(pedido.troco_para)}`
    }
  }

  let blocoValores = ''
  if (taxaEntrega && subtotal) {
    blocoValores = `*💰 Subtotal:* ${subtotal}\n*🛵 Taxa de entrega:* ${taxaEntrega}\n*💰 TOTAL: ${total}*`
  } else {
    blocoValores = `*💰 Total: ${total}*`
  }

  return `${CONFIG_LOJA.emoji} *${CONFIG_LOJA.nome}* ${CONFIG_LOJA.emoji}

✅ *Pedido Confirmado!*

Olá, ${pedido.nome_cliente || 'Cliente'}! 👋

Seu pedido foi recebido com sucesso!

*📋 Itens:*
${listaItens}

${blocoValores}
${infoCupom}
*💳 Pagamento:* ${formaPagamento}${infoTrocoCliente}
*📦 Tipo:* ${tipoEntrega}${infoEntregaCliente}

⏱️ *Tempo estimado: ${opcoes.tempoEntrega || '20-30'} minutos*

Obrigado pela preferência!
_${CONFIG_LOJA.nome} - ${CONFIG_LOJA.slogan}_`
}

/**
 * Gera mensagem para o entregador (apenas quando for delivery)
 */
export function gerarMensagemEntregador(pedido) {
  const itens = pedido.itens_pedido || pedido.items || []
  const listaItens = itens.map(item => formatarLinhaItemPedido(item, { mostrarValor: false })).join('\n')

  const formaPagamento = traduzirFormaPagamento(pedido.forma_pagamento || pedido.payment_method)
  const telefoneFormatado = formatarTelefone(pedido.telefone)

  let infoTroco = ''
  if (pedido.troco_para && Number(pedido.troco_para) > 0) {
    if (Number(pedido.troco_para) > Number(pedido.total)) {
      const troco = Number(pedido.troco_para) - Number(pedido.total)
      infoTroco = `\n💵 *Levar troco de:* ${formatarMoeda(troco)} (para ${formatarMoeda(pedido.troco_para)})`
    } else {
      infoTroco = `\n💵 *Troco:* ${formatarMoeda(pedido.troco_para)}`
    }
  }
  const infoCupom = formatarResumoCupom(pedido)

  // Monta o endereço completo
  // O campo "referencia" contém o ponto de referência/endereço digitado pelo cliente
  const enderecoCompleto = pedido.referencia || pedido.endereco || 'Não informado'

  return `🛵 *NOVA ENTREGA - ${CONFIG_LOJA.nome}* 🛵

*Pedido #${pedido.numero_pedido || pedido.id?.slice(0, 8)}*

*👤 Cliente:* ${pedido.nome_cliente || pedido.customer_name || 'Cliente'}
*📞 Telefone:* ${telefoneFormatado}

*🏘️ Bairro:* ${pedido.bairro || 'Não informado'}
*📍 Endereço/Referência:* ${enderecoCompleto}
${pedido.complemento ? `*🏠 Complemento:* ${pedido.complemento}` : ''}

*📋 Itens:*
${listaItens}

*💰 Total: ${formatarMoeda(pedido.total)}*
${infoCupom}
*💳 Pagamento:* ${formaPagamento}${infoTroco}
${pedido.observacoes ? `\n*📝 Obs:* ${pedido.observacoes}` : ''}

_Aguarde o pedido ficar pronto!_ ⏳`
}

/**
 * Gera mensagem de atualização de status
 */
export function gerarMensagemStatusAtualizado(pedido, novoStatus) {
  const statusEmojis = {
    'pendente': '⏳',
    'confirmado': '✅',
    'preparando': '👨‍🍳',
    'pronto': '🍽️',
    'saiu_entrega': '🛵',
    'saiu_para_entrega': '🛵',
    'entregue': '✅',
    'finalizado': '🎉',
    'cancelado': '❌'
  }

  const statusTextos = {
    'pendente': 'Aguardando confirmação',
    'confirmado': 'Pedido confirmado',
    'preparando': 'Preparando pedido',
    'pronto': 'Pedido pronto',
    'saiu_entrega': 'Saiu para entrega',
    'saiu_para_entrega': 'Saiu para entrega',
    'entregue': 'Pedido entregue',
    'finalizado': 'Pedido finalizado',
    'cancelado': 'Pedido cancelado'
  }

  const emoji = statusEmojis[novoStatus] || '📋'
  const texto = statusTextos[novoStatus] || novoStatus

  let mensagemExtra = ''
  if (novoStatus === 'preparando') {
    mensagemExtra = '\n\nEstamos preparando seu pedido.'
  } else if (novoStatus === 'pronto') {
    if (pedido.tipo_entrega === 'retirada') {
      mensagemExtra = `\n\nPedido pronto para retirada!\n\n📍 *Local:*\n${CONFIG_LOJA.localizacao.rua}\n🗺️ ${CONFIG_LOJA.localizacao.mapsLink}`
    } else {
      mensagemExtra = '\n\nPedido pronto para retirada/entrega!'
    }
  } else if (novoStatus === 'saiu_entrega' || novoStatus === 'saiu_para_entrega') {
    mensagemExtra = '\n\nEntregador a caminho! 🏍️'
  } else if (novoStatus === 'entregue' || novoStatus === 'finalizado') {
    mensagemExtra = '\n\nObrigado pela preferência!'
  }

  return `${CONFIG_LOJA.emoji} *${CONFIG_LOJA.nome}* ${CONFIG_LOJA.emoji}

${emoji} *Atualização do Pedido #${pedido.numero_pedido || pedido.id?.slice(0, 8)}*

*Status:* ${texto}${mensagemExtra}`
}

/**
 * Traduz forma de pagamento
 */
function traduzirFormaPagamento(metodo) {
  if (!metodo) return 'Não informado'
  const metodoLower = metodo.toLowerCase()
  const traducoes = {
    'cash': '💵 Dinheiro',
    'dinheiro': '💵 Dinheiro',
    'pix': '📱 PIX',
    'credit': '💳 Cartão de Crédito',
    'credito': '💳 Cartão de Crédito',
    'cartão': '💳 Cartão',
    'cartao': '💳 Cartão',
    'debit': '💳 Cartão de Débito',
    'debito': '💳 Cartão de Débito',
    'dividido': '💳 Pagamento Dividido'
  }
  return traducoes[metodoLower] || metodo
}

export default {
  gerarMensagemPedidoRecebido,
  gerarMensagemCliente,
  gerarMensagemStatusAtualizado,
  gerarMensagemEntregador,
  formatarMoeda,
  CONFIG_LOJA
}
