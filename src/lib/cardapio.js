import { supabase } from './supabase.js'
import { formatarMoeda } from './mensagens.js'

const TTL_CARDAPIO_MS = 5 * 60 * 1000
const LIMITE_RESULTADOS = 5

let cacheCardapio = null
let cacheAtualizadoEm = 0

function normalizar(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenizar(texto) {
  return normalizar(texto)
    .split(' ')
    .filter((parte) => parte.length >= 2)
    .filter((parte) => !['tem', 'quanto', 'custa', 'valor', 'preco', 'quero', 'uma', 'um', 'por', 'favor'].includes(parte))
}

function produtoEhPizza(item) {
  return item.tipo === 'produto' && (
    item.tipo_cardapio === 'pizza_sabor' ||
    normalizar(item.categoria).includes('pizza') ||
    normalizar(item.nome).startsWith('pizza')
  )
}

function produtoEhEspeto(item) {
  const alvo = `${item.nome} ${item.categoria} ${item.descricao}`
  return /\bespet/.test(normalizar(alvo))
}

function precoBaseProduto(produto) {
  const precosOpcoes = (produto.opcoes || [])
    .map((opcao) => Number(opcao.preco))
    .filter((preco) => Number.isFinite(preco) && preco > 0)

  if (precosOpcoes.length > 0) return Math.min(...precosOpcoes)
  return Number(produto.preco || 0)
}

function formatarLinhaProduto(item) {
  if (produtoEhPizza(item)) {
    const sabores = (item.opcoes || []).map((opcao) => opcao.nome)
    const previewSabores = sabores.slice(0, 4).join(', ')
    const complemento = sabores.length > 0
      ? ` | escolha 1 ou 2 sabores${previewSabores ? `: ${previewSabores}${sabores.length > 4 ? '...' : ''}` : ''}`
      : ''
    return `${item.nome} - a partir de ${formatarMoeda(precoBaseProduto(item))}${complemento}`
  }

  if (item.opcoes?.length) {
    const opcoes = item.opcoes
      .slice(0, 4)
      .map((opcao) => `${opcao.nome} ${formatarMoeda(opcao.preco)}`)
      .join(' | ')
    return `${item.nome} - ${opcoes}`
  }

  const descricao = item.descricao ? ` | ${item.descricao}` : ''
  return `${item.nome} - ${formatarMoeda(item.preco)}${descricao}`
}

async function carregarCardapio() {
  const agora = Date.now()
  if (cacheCardapio && (agora - cacheAtualizadoEm) < TTL_CARDAPIO_MS) return cacheCardapio

  const [resProdutos, resBebidas, resCombos] = await Promise.all([
    supabase
      .from('produtos')
      .select('id, slug, nome, descricao, preco, categoria, ordem, tipo_cardapio')
      .eq('disponivel', true)
      .order('ordem', { ascending: true })
      .order('nome', { ascending: true }),
    supabase
      .from('bebidas')
      .select('id, nome, descricao, preco, categoria, ordem')
      .eq('disponivel', true)
      .order('ordem', { ascending: true })
      .order('nome', { ascending: true }),
    supabase
      .from('combos')
      .select('id, nome, descricao, preco, ordem')
      .eq('disponivel', true)
      .order('ordem', { ascending: true })
      .order('nome', { ascending: true })
  ])

  if (resProdutos.error) throw resProdutos.error
  if (resBebidas.error) throw resBebidas.error
  if (resCombos.error) throw resCombos.error

  const produtos = (resProdutos.data || []).map((produto) => ({
    ...produto,
    tipo: 'produto',
    preco: Number(produto.preco || 0),
    opcoes: []
  }))

  const idsProdutos = produtos.map((produto) => produto.id)
  if (idsProdutos.length > 0) {
    const { data: grupos, error: erroGrupos } = await supabase
      .from('produto_opcao_grupos')
      .select('id, produto_id, nome, produto_opcoes(id, nome, descricao, preco, disponivel, ordem, metadata)')
      .in('produto_id', idsProdutos)
      .order('ordem', { ascending: true })

    if (erroGrupos) throw erroGrupos

    const opcoesPorProduto = new Map()
    for (const grupo of grupos || []) {
      const opcoes = (grupo.produto_opcoes || [])
        .filter((opcao) => opcao.disponivel !== false)
        .sort((a, b) => Number(a.ordem || 0) - Number(b.ordem || 0))
        .map((opcao) => ({
          id: opcao.id,
          grupo: grupo.nome,
          nome: opcao.nome,
          descricao: opcao.descricao || '',
          preco: Number(opcao.preco || 0),
          metadata: opcao.metadata || {}
        }))
      opcoesPorProduto.set(grupo.produto_id, [...(opcoesPorProduto.get(grupo.produto_id) || []), ...opcoes])
    }

    for (const produto of produtos) {
      produto.opcoes = opcoesPorProduto.get(produto.id) || []
    }
  }

  const bebidas = (resBebidas.data || []).map((bebida) => ({
    ...bebida,
    tipo: 'bebida',
    preco: Number(bebida.preco || 0),
    opcoes: []
  }))

  const combos = (resCombos.data || []).map((combo) => ({
    ...combo,
    tipo: 'combo',
    categoria: 'Combos',
    preco: Number(combo.preco || 0),
    opcoes: []
  }))

  cacheCardapio = [...produtos, ...bebidas, ...combos].map((item) => ({
    ...item,
    busca: normalizar([
      item.nome,
      item.descricao,
      item.categoria,
      ...(item.opcoes || []).flatMap((opcao) => [opcao.nome, opcao.descricao])
    ].filter(Boolean).join(' '))
  }))
  cacheAtualizadoEm = agora
  return cacheCardapio
}

export async function responderConsultaCardapio(mensagem) {
  const termos = tokenizar(mensagem)
  const cardapio = await carregarCardapio()

  const querPizza = termos.some((termo) => termo.startsWith('pizz'))
  const querEspeto = termos.some((termo) => termo.startsWith('espet'))

  let candidatos = cardapio

  if (querPizza) candidatos = candidatos.filter(produtoEhPizza)
  else if (querEspeto) candidatos = candidatos.filter(produtoEhEspeto)
  else if (termos.length > 0) {
    candidatos = candidatos.filter((item) => termos.every((termo) => item.busca.includes(termo)))
  }

  if (candidatos.length === 0) return null

  const ordenados = candidatos
    .map((item) => {
      let score = 0
      for (const termo of termos) {
        if (normalizar(item.nome).includes(termo)) score += 4
        if (normalizar(item.categoria).includes(termo)) score += 3
        if ((item.opcoes || []).some((opcao) => normalizar(opcao.nome).includes(termo))) score += 2
        if (normalizar(item.descricao).includes(termo)) score += 1
      }
      if (querPizza && produtoEhPizza(item)) score += 5
      if (querEspeto && produtoEhEspeto(item)) score += 5
      return { item, score }
    })
    .sort((a, b) => b.score - a.score || Number(a.item.ordem || 0) - Number(b.item.ordem || 0))
    .slice(0, LIMITE_RESULTADOS)
    .map(({ item }) => item)

  const titulo = querPizza
    ? 'Temos pizzas por tamanho. Você escolhe 1 ou 2 sabores e o valor cobrado é o maior sabor escolhido:'
    : querEspeto
      ? 'Temos esses espetinhos/opcoes na brasa:'
      : 'Encontrei essas opcoes no cardapio:'

  return `${titulo}\n${ordenados.map((item) => `• ${formatarLinhaProduto(item)}`).join('\n')}`
}

export function invalidarCacheCardapio() {
  cacheCardapio = null
  cacheAtualizadoEm = 0
}
