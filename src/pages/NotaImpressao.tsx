import { ArrowLeft, Printer } from 'lucide-react'
import { useParams } from 'react-router'
import { Danfse } from '../components/Danfse'
import { Button, Empty } from '../components/ui'
import { useDB } from '../data/store'

/** A nota sozinha na página, para imprimir ou salvar em PDF pelo navegador */
export function NotaImpressao() {
  const { id } = useParams()
  const { db,modo,arquivoNota } = useDB()
  const nota = db.notas.find((n) => n.id === id)

  if(modo==='real')return <div className="p-6"><Button onClick={async()=>{if(!id)return;const janela=window.open('about:blank','_blank');if(janela)janela.opener=null;const r=await arquivoNota(id,'pdf');if(r&&janela)janela.location.href=r.url;else janela?.close()}}>Baixar PDF autorizado</Button></div>

  return (
    <div className="min-h-dvh bg-surface px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 print:hidden">
        <a href="#/notas"><Button variant="ghost" icon={<ArrowLeft size={16} />}>Notas fiscais</Button></a>
        {nota && <Button icon={<Printer size={16} />} onClick={() => window.print()}>Imprimir ou salvar PDF</Button>}
      </div>
      {nota ? <Danfse nota={nota} hotel={db.hotel} /> : (
        <div className="mx-auto max-w-lg"><Empty icon={<Printer />} title="Nota não encontrada" desc="As notas da demonstração ficam só no navegador onde foram emitidas." /></div>
      )}
    </div>
  )
}
