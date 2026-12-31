import { identificarCaracteristicas } from '../classificacao/perfil.ts';
import type { Configuracao } from '../ambiente.ts';
import { classificar, type TipoVaga, type VagaColetada } from '../classificacao/classificador.ts';

// Filtros de seleção e acompanhamento pertencem ao usuário. Ao reencontrar uma
// vaga, atualizamos apenas os dados do anúncio, sem apagar interesse ou candidatura.
export async function gravarVagas(
  banco: D1Database,
  fonte: number,
  vagas: VagaColetada[],
  configuracao: Configuracao,
  listaCompleta: boolean,
) {
  // As preferências foram gravadas em texto JSON e precisam voltar a ser listas e objetos.
  const tipos = JSON.parse(configuracao.tipos) as TipoVaga[];
  // O Map conserva uma entrada por identificador para não contar o mesmo anúncio duas vezes na coleta.
  const unicas = new Map(vagas.map((vaga) => [vaga.idExterno, vaga]));
  const perfil = JSON.parse(configuracao.perfil);
  const registros = [...unicas.values()].map((vaga) => {
    // Extraímos modalidade, jornada e estados uma única vez e passamos o resultado ao classificador.
    const caracteristicas = identificarCaracteristicas(vaga);
    const resultado = classificar(
      vaga,
      tipos,
      { incluirPcd: !!configuracao.incluir_pcd, incluirMulheres: !!configuracao.incluir_mulheres },
      perfil,
      caracteristicas,
    );
    return { ...vaga, ...caracteristicas, ...resultado };
  });
  // O D1 lê cada item da lista com json_each. Assim, 50 vagas usam duas instruções SQL,
  // mesmo quando o quadro tem centenas de anúncios e o Worker precisa dividir o trabalho.
  let novas = 0;
  for (let inicio = 0; inicio < registros.length; inicio += 50) {
    const lote = JSON.stringify(
      registros.slice(inicio, inicio + 50).map((vaga) => ({
        id: vaga.idExterno,
        titulo: vaga.titulo,
        empresa: vaga.empresa,
        url: vaga.url,
        localidade: vaga.localidade,
        tipo: vaga.tipo,
        classificacao: vaga.classificacao,
        motivo: vaga.motivo,
        publicada: vaga.publicadaEm,
        descricao: vaga.detalhes ? vaga.descricao || undefined : undefined,
        ...vaga.detalhes,
        marcadores: vaga.marcadores.join(','),
        modalidade: vaga.modalidade,
        noturna: Number(vaga.noturna),
        estados: vaga.ufs.join(','),
      })),
    );
    // A primeira instrução conta apenas inclusões. As duas fazem parte da mesma transação.
    const [inclusao] = await banco.batch([
      banco
        .prepare(
          `INSERT INTO vagas
          (fonte_id,id_externo,titulo,empresa,url,localidade,tipo,classificacao,motivo,publicada_em,marcadores)
         SELECT ?, value->>'id', value->>'titulo', value->>'empresa', value->>'url',
           value->>'localidade', value->>'tipo', value->>'classificacao', value->>'motivo',
           value->>'publicada', value->>'marcadores'
         FROM json_each(?) WHERE true
         ON CONFLICT(fonte_id,id_externo) DO NOTHING`,
        )
        .bind(fonte, lote),
      // Mantemos candidatura, interesse, leitura e notificações ao atualizar uma vaga conhecida.
      banco
        .prepare(
          `UPDATE vagas SET
          titulo=item.value->>'titulo', empresa=item.value->>'empresa', url=item.value->>'url',
          localidade=item.value->>'localidade', tipo=item.value->>'tipo',
          classificacao=item.value->>'classificacao', motivo=item.value->>'motivo',
          publicada_em=coalesce(item.value->>'publicada', publicada_em),
          descricao=coalesce(item.value->>'descricao', descricao),
          requisitos=coalesce(item.value->>'requisitos', requisitos),
          tecnologias=coalesce(item.value->>'tecnologias', tecnologias),
          contratacao=coalesce(item.value->>'contratacao', contratacao),
          remuneracao=coalesce(item.value->>'remuneracao', remuneracao),
          inscricoes_ate=coalesce(item.value->>'inscricoesAte', inscricoes_ate),
          marcadores=item.value->>'marcadores', modalidade=item.value->>'modalidade',
          noturna=item.value->>'noturna', estados=item.value->>'estados',
          ultima_confirmacao=CURRENT_TIMESTAMP, ausencias=0,
          encerrada_em=CASE WHEN datetime(coalesce(item.value->>'inscricoesAte', inscricoes_ate)) <= CURRENT_TIMESTAMP
                            THEN coalesce(encerrada_em,CURRENT_TIMESTAMP) ELSE NULL END
         FROM json_each(?) AS item
         WHERE vagas.id=(SELECT alvo.id FROM vagas AS alvo
           WHERE alvo.fonte_id=? AND alvo.id_externo=item.value->>'id')`,
        )
        .bind(lote, fonte),
    ]);
    novas += inclusao.meta.changes;
  }
  // Listagens parciais e consultas com erro nunca devem encerrar oportunidades.
  if (listaCompleta) {
    // Uma primeira ausência fica registrada. A segunda consecutiva marca o encerramento da vaga.
    await banco
      .prepare(
        `UPDATE vagas SET ausencias=ausencias+1,
 encerrada_em=CASE WHEN ausencias>=1 THEN CURRENT_TIMESTAMP ELSE NULL END
 WHERE fonte_id=? AND encerrada_em IS NULL AND id_externo NOT IN (SELECT value FROM json_each(?))`,
      )
      .bind(fonte, JSON.stringify([...unicas.keys()]))
      .run();
  }
  // A fila recebe duas medidas distintas, o total de anúncios únicos lidos e quantos eram novos.
  return { novas, lidas: registros.length };
}
