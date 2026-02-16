import { useEffect, useMemo, useState } from 'react'
import type {
  ConfiguracaoAplicacao,
  EstadoAplicacao,
  EstadoConexao,
  PedidoLista,
  RegistroFilaImpressao,
  TipoFilaImpressao
} from '../electron/servicos/tipos'

const configuracaoPadrao: ConfiguracaoAplicacao = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  nomeImpressora: '',
  larguraPapelMm: 80,
  tamanhoFonteBasePx: 15,
  espacamentoLinha: 1.35,
  espacamentoItensPx: 8,
  intervaloPollingSegundos: 5,
  copias: 1,
  autoImpressao: true,
  tema: 'sistema'
}

const estadoPadrao: EstadoAplicacao = {
  fila: [],
  pedidos: [],
  impressoras: [],
  conexao: {
    conectado: false,
    mensagem: 'Inicializando...',
    ultimaAtualizacao: new Date().toISOString()
  },
  configuracao: configuracaoPadrao,
  logs: []
}

type MensagemTopo = {
  tipo: 'sucesso' | 'erro' | 'aviso'
  texto: string
}

const formatarDataHora = (valor?: string | null) => {
  if (!valor) return '-'
  const data = new Date(valor)
  if (Number.isNaN(data.getTime())) return '-'

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(data)
}

const formatarMoeda = (valor?: number | null) =>
  `R$ ${Number(valor || 0).toFixed(2).replace('.', ',')}`

const classeBadgeStatus = (status: string) => {
  if (status === 'pendente') return 'bg-amber-100 text-amber-900 border-amber-200'
  if (status === 'processando') return 'bg-blue-100 text-blue-900 border-blue-200'
  if (status === 'impresso') return 'bg-green-100 text-green-900 border-green-200'
  if (status === 'erro') return 'bg-red-100 text-red-900 border-red-200'
  return 'bg-zinc-100 text-zinc-700 border-zinc-200'
}

const classeBadgeConexao = (conexao: EstadoConexao) =>
  conexao.conectado
    ? 'bg-green-100 text-green-800 border-green-200'
    : 'bg-red-100 text-red-700 border-red-200'

const classeMensagemTopo = (tipo: MensagemTopo['tipo']) => {
  if (tipo === 'sucesso') return 'border-green-200 bg-green-50 text-green-700'
  if (tipo === 'erro') return 'border-red-200 bg-red-50 text-red-700'
  return 'border-amber-200 bg-amber-50 text-amber-700'
}

const largurasPapelSugeridas = [58, 80, 90, 112]

export default function App() {
  const [estado, setEstado] = useState<EstadoAplicacao>(estadoPadrao)
  const [configuracaoLocal, setConfiguracaoLocal] = useState<ConfiguracaoAplicacao>(configuracaoPadrao)
  const [salvandoConfiguracao, setSalvandoConfiguracao] = useState(false)
  const [processandoFila, setProcessandoFila] = useState(false)
  const [mensagemTopo, setMensagemTopo] = useState<MensagemTopo | null>(null)

  useEffect(() => {
    let cancelado = false
    const removerInscricao = window.reiDoChurrascoImpressao.aoAtualizarEstado((estadoRecebido) => {
      if (cancelado) return
      setEstado(estadoRecebido)
      setConfiguracaoLocal(estadoRecebido.configuracao)
    })

    window.reiDoChurrascoImpressao.obterEstadoInicial().then((estadoInicial) => {
      if (cancelado) return
      setEstado(estadoInicial)
      setConfiguracaoLocal(estadoInicial.configuracao)
    })

    return () => {
      cancelado = true
      removerInscricao()
    }
  }, [])

  useEffect(() => {
    const tema = configuracaoLocal.tema
    const elementoHtml = document.documentElement

    if (tema === 'escuro') {
      elementoHtml.classList.add('dark')
      return
    }

    if (tema === 'claro') {
      elementoHtml.classList.remove('dark')
      return
    }

    const prefereEscuro = window.matchMedia('(prefers-color-scheme: dark)').matches
    if (prefereEscuro) {
      elementoHtml.classList.add('dark')
    } else {
      elementoHtml.classList.remove('dark')
    }
  }, [configuracaoLocal.tema])

  const pedidosRecentes = useMemo(() => estado.pedidos.slice(0, 40), [estado.pedidos])
  const filaOrdenada = useMemo(() => estado.fila.slice(0, 80), [estado.fila])

  const atualizarMensagem = (tipo: MensagemTopo['tipo'], texto: string) => {
    setMensagemTopo({ tipo, texto })
    window.setTimeout(() => {
      setMensagemTopo((atual) => {
        if (atual?.texto !== texto) return atual
        return null
      })
    }, 3200)
  }

  const salvarConfiguracao = async () => {
    setSalvandoConfiguracao(true)
    try {
      const configuracaoSalva = await window.reiDoChurrascoImpressao.salvarConfiguracao(configuracaoLocal)
      setConfiguracaoLocal(configuracaoSalva)
      atualizarMensagem('sucesso', 'Configuracoes salvas com sucesso.')
      await window.reiDoChurrascoImpressao.atualizarPainel()
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : 'Falha ao salvar configuracoes.'
      atualizarMensagem('erro', mensagem)
    } finally {
      setSalvandoConfiguracao(false)
    }
  }

  const atualizarImpressoras = async () => {
    try {
      await window.reiDoChurrascoImpressao.atualizarImpressoras()
      atualizarMensagem('sucesso', 'Lista de impressoras atualizada.')
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : 'Falha ao carregar impressoras.'
      atualizarMensagem('erro', mensagem)
    }
  }

  const imprimirManual = async (pedidoId: string, tipo: TipoFilaImpressao) => {
    const resultado = await window.reiDoChurrascoImpressao.imprimirManual(pedidoId, tipo)

    if (resultado.sucesso) {
      atualizarMensagem('sucesso', `Pedido ${pedidoId.slice(0, 8)} enviado para impressao (${tipo}).`)
      return
    }

    if (resultado.duplicado) {
      atualizarMensagem('aviso', 'Esse pedido ja esta em processamento na fila de impressao.')
      return
    }

    atualizarMensagem('erro', resultado.erro || 'Nao foi possivel enfileirar a impressao.')
  }

  const processarFilaAgora = async () => {
    setProcessandoFila(true)
    try {
      await window.reiDoChurrascoImpressao.processarFilaAgora()
      atualizarMensagem('sucesso', 'Processamento manual da fila iniciado.')
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : 'Falha ao processar fila.'
      atualizarMensagem('erro', mensagem)
    } finally {
      setProcessandoFila(false)
    }
  }

  const reimprimirRegistro = async (idFila: string) => {
    const resultado = await window.reiDoChurrascoImpressao.reimprimirFila(idFila)
    if (resultado.sucesso) {
      atualizarMensagem('sucesso', 'Registro reenviado para impressao.')
      return
    }
    atualizarMensagem('erro', resultado.erro || 'Falha ao reenviar registro para impressao.')
  }

  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 p-4 md:p-6">
      <div className="max-w-[1600px] mx-auto space-y-4">
        <header className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-cartao p-4 md:p-5 flex flex-col gap-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] font-semibold text-vermelho-700 dark:text-dourado-400">
                Rei do Churrasco
              </p>
              <h1 className="text-2xl md:text-3xl font-bold">Painel de Impressao em Tempo Real</h1>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                Monitoramento da fila, impressao automatica de novos itens e reimpressao manual.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-3 py-1.5 rounded-full border text-xs font-semibold ${classeBadgeConexao(estado.conexao)}`}>
                {estado.conexao.conectado ? 'Conectado' : 'Desconectado'}
              </span>
              <button
                type="button"
                onClick={processarFilaAgora}
                disabled={processandoFila}
                className="px-3 py-2 rounded-lg bg-vermelho-600 hover:bg-vermelho-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {processandoFila ? 'Processando...' : 'Processar Fila Agora'}
              </button>
            </div>
          </div>

          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {estado.conexao.mensagem} • Atualizado em {formatarDataHora(estado.conexao.ultimaAtualizacao)}
          </div>

          {mensagemTopo && (
            <div className={`rounded-lg border px-3 py-2 text-sm font-medium ${classeMensagemTopo(mensagemTopo.tipo)}`}>
              {mensagemTopo.texto}
            </div>
          )}
        </header>

        <section className="grid gap-4 xl:grid-cols-[360px_1fr]">
          <div className="space-y-4">
            <article className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-cartao p-4 space-y-4">
              <h2 className="text-base font-bold">Configuracoes de Conexao e Impressao</h2>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Supabase URL</label>
                <input
                  type="text"
                  value={configuracaoLocal.supabaseUrl}
                  onChange={(evento) => setConfiguracaoLocal((atual) => ({ ...atual, supabaseUrl: evento.target.value }))}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                  placeholder="https://seu-projeto.supabase.co"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Supabase Anon Key</label>
                <input
                  type="password"
                  value={configuracaoLocal.supabaseAnonKey}
                  onChange={(evento) => setConfiguracaoLocal((atual) => ({ ...atual, supabaseAnonKey: evento.target.value }))}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                  placeholder="Cole a chave anon"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Impressora</label>
                  <button
                    type="button"
                    onClick={atualizarImpressoras}
                    className="text-xs font-semibold text-vermelho-700 dark:text-dourado-400 hover:underline"
                  >
                    Atualizar lista
                  </button>
                </div>
                <select
                  value={configuracaoLocal.nomeImpressora}
                  onChange={(evento) => setConfiguracaoLocal((atual) => ({ ...atual, nomeImpressora: evento.target.value }))}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                >
                  <option value="">Selecione uma impressora</option>
                  {estado.impressoras.map((impressora) => (
                    <option key={impressora} value={impressora}>
                      {impressora}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Papel (mm)</label>
                  <div className="flex flex-wrap gap-1.5">
                    {largurasPapelSugeridas.map((largura) => {
                      const ativo = Number(configuracaoLocal.larguraPapelMm) === largura
                      return (
                        <button
                          key={largura}
                          type="button"
                          onClick={() => setConfiguracaoLocal((atual) => ({ ...atual, larguraPapelMm: largura }))}
                          className={`px-2 py-1 rounded-md border text-xs font-semibold transition-colors ${
                            ativo
                              ? 'bg-vermelho-600 text-white border-vermelho-700'
                              : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200'
                          }`}
                        >
                          {largura}mm
                        </button>
                      )
                    })}
                  </div>
                  <input
                    type="number"
                    min={48}
                    max={120}
                    value={configuracaoLocal.larguraPapelMm}
                    onChange={(evento) => setConfiguracaoLocal((atual) => ({
                      ...atual,
                      larguraPapelMm: Number(evento.target.value || atual.larguraPapelMm || 80)
                    }))}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Tema</label>
                  <select
                    value={configuracaoLocal.tema}
                    onChange={(evento) => {
                      const tema = evento.target.value === 'claro' || evento.target.value === 'escuro'
                        ? evento.target.value
                        : 'sistema'
                      setConfiguracaoLocal((atual) => ({ ...atual, tema }))
                    }}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                  >
                    <option value="sistema">Sistema</option>
                    <option value="claro">Claro</option>
                    <option value="escuro">Escuro</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Fonte (px)</label>
                  <input
                    type="number"
                    min={10}
                    max={24}
                    value={configuracaoLocal.tamanhoFonteBasePx}
                    onChange={(evento) => setConfiguracaoLocal((atual) => ({
                      ...atual,
                      tamanhoFonteBasePx: Number(evento.target.value || atual.tamanhoFonteBasePx || 15)
                    }))}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Altura linha</label>
                  <input
                    type="number"
                    min={1}
                    max={2.2}
                    step={0.05}
                    value={configuracaoLocal.espacamentoLinha}
                    onChange={(evento) => setConfiguracaoLocal((atual) => ({
                      ...atual,
                      espacamentoLinha: Number(evento.target.value || atual.espacamentoLinha || 1.35)
                    }))}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Espaco itens (px)</label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={configuracaoLocal.espacamentoItensPx}
                    onChange={(evento) => setConfiguracaoLocal((atual) => ({
                      ...atual,
                      espacamentoItensPx: Number(evento.target.value || atual.espacamentoItensPx || 8)
                    }))}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Polling (s)</label>
                  <input
                    type="number"
                    min={2}
                    value={configuracaoLocal.intervaloPollingSegundos}
                    onChange={(evento) => setConfiguracaoLocal((atual) => ({
                      ...atual,
                      intervaloPollingSegundos: Math.max(2, Number(evento.target.value || 2))
                    }))}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Copias</label>
                  <input
                    type="number"
                    min={1}
                    value={configuracaoLocal.copias}
                    onChange={(evento) => setConfiguracaoLocal((atual) => ({
                      ...atual,
                      copias: Math.max(1, Number(evento.target.value || 1))
                    }))}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={configuracaoLocal.autoImpressao}
                  onChange={(evento) => setConfiguracaoLocal((atual) => ({ ...atual, autoImpressao: evento.target.checked }))}
                  className="rounded border-zinc-300"
                />
                Ativar impressao automatica da fila
              </label>

              <button
                type="button"
                disabled={salvandoConfiguracao}
                onClick={salvarConfiguracao}
                className="w-full rounded-lg bg-vermelho-600 hover:bg-vermelho-700 disabled:opacity-60 px-4 py-2.5 text-white text-sm font-semibold transition-colors"
              >
                {salvandoConfiguracao ? 'Salvando...' : 'Salvar Configuracoes'}
              </button>
            </article>

            <article className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-cartao p-4">
              <h2 className="text-base font-bold mb-3">Logs de Execucao</h2>
              <div className="space-y-2 max-h-[280px] overflow-auto pr-1">
                {estado.logs.length === 0 && (
                  <p className="text-sm text-zinc-500">Sem logs recentes.</p>
                )}
                {estado.logs.map((registro) => (
                  <div key={registro.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2 text-xs bg-zinc-50 dark:bg-zinc-950">
                    <div className="font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wide">{registro.nivel}</div>
                    <div className="text-zinc-700 dark:text-zinc-300 mt-1">{registro.mensagem}</div>
                    <div className="text-zinc-500 mt-1">{formatarDataHora(registro.criadoEm)}</div>
                  </div>
                ))}
              </div>
            </article>
          </div>

          <div className="space-y-4">
            <article className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-cartao p-4">
              <div className="flex items-center justify-between mb-3 gap-2">
                <h2 className="text-base font-bold">Fila de Impressao</h2>
                <button
                  type="button"
                  onClick={() => window.reiDoChurrascoImpressao.atualizarPainel()}
                  className="text-xs font-semibold text-vermelho-700 dark:text-dourado-400 hover:underline"
                >
                  Atualizar
                </button>
              </div>

              <div className="overflow-auto">
                <table className="min-w-full text-xs md:text-sm">
                  <thead>
                    <tr className="text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                      <th className="py-2 pr-2">Pedido</th>
                      <th className="py-2 pr-2">Tipo</th>
                      <th className="py-2 pr-2">Escopo</th>
                      <th className="py-2 pr-2">Status</th>
                      <th className="py-2 pr-2">Tentativas</th>
                      <th className="py-2 pr-2">Criado</th>
                      <th className="py-2">Acao</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filaOrdenada.length === 0 && (
                      <tr>
                        <td className="py-4 text-zinc-500" colSpan={7}>Nenhum item na fila.</td>
                      </tr>
                    )}
                    {filaOrdenada.map((registro: RegistroFilaImpressao) => (
                      <tr key={registro.id} className="border-b border-zinc-100 dark:border-zinc-800/60">
                        <td className="py-2 pr-2 font-mono">#{registro.pedido_id.slice(0, 8)}</td>
                        <td className="py-2 pr-2 uppercase">{registro.tipo}</td>
                        <td className="py-2 pr-2">{registro.escopo === 'itens_novos' ? 'itens novos' : 'pedido completo'}</td>
                        <td className="py-2 pr-2">
                          <span className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold ${classeBadgeStatus(registro.status)}`}>
                            {registro.status}
                          </span>
                        </td>
                        <td className="py-2 pr-2">{registro.tentativas || 0}</td>
                        <td className="py-2 pr-2">{formatarDataHora(registro.criado_em || registro.created_at)}</td>
                        <td className="py-2">
                          <button
                            type="button"
                            className="text-[11px] font-semibold text-vermelho-700 dark:text-dourado-400 hover:underline"
                            onClick={() => reimprimirRegistro(registro.id)}
                          >
                            Reimprimir
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-cartao p-4">
              <h2 className="text-base font-bold mb-3">Pedidos Recentes</h2>

              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {pedidosRecentes.length === 0 && (
                  <p className="text-sm text-zinc-500">Nenhum pedido encontrado.</p>
                )}

                {pedidosRecentes.map((pedido: PedidoLista) => (
                  <div key={pedido.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="font-semibold text-sm">#{pedido.numero_pedido || pedido.id.slice(0, 8)}</p>
                      <span className="text-[11px] uppercase rounded-full bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5">{pedido.status || 'pendente'}</span>
                    </div>

                    <p className="text-sm font-medium">{pedido.nome_cliente || 'Cliente'}</p>
                    <p className="text-xs text-zinc-500 mt-1">{pedido.tipo_entrega || '-'} • {formatarMoeda(pedido.total)}</p>
                    <p className="text-xs text-zinc-500">{formatarDataHora(pedido.created_at)}</p>

                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => imprimirManual(pedido.id, 'cozinha')}
                        className="flex-1 rounded-lg bg-vermelho-600 hover:bg-vermelho-700 text-white text-xs font-semibold px-2 py-2"
                      >
                        Cozinha
                      </button>
                      <button
                        type="button"
                        onClick={() => imprimirManual(pedido.id, 'cliente')}
                        className="flex-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold px-2 py-2"
                      >
                        Cliente
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </div>
        </section>
      </div>
    </main>
  )
}
