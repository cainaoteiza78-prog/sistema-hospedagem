import { Link } from 'react-router'
import { Button, Card } from './ui'

export function AvisoQuartosVazios({ gerente = false }: { gerente?: boolean }) {
  return <Card className="mb-5" tour="quartos-vazios">
    <p className="text-section">Nenhum quarto disponível no cadastro ainda.</p>
    <p className="mt-1 text-caption text-muted">O gerente cadastra ou ativa os quartos em Cadastros → Quartos.</p>
    {gerente && <Link className="mt-3 inline-block" to="/cadastros/quartos"><Button>Cadastrar quartos</Button></Link>}
  </Card>
}
