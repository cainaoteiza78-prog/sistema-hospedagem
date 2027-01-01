# Sistema de Hospedagem

Cópia de apresentação do código-fonte original, sanitizada para avaliação técnica. O sistema foi concebido para centralizar reservas, cadastros de hóspedes e empresas, operação da recepção, checkout e gestão de solicitações fiscais. Esta seleção preserva a estrutura e os contratos de código revisados sem distribuir dados reais, credenciais, registros fiscais, mídias particulares ou histórico de produção.

## Arquitetura e navegação pelo código

- `src/data/types.ts`: modelo de hotel, acomodações, empresas, hóspedes, estadias, notas e pagamentos.
- `src/data/regras.ts`: regras de domínio, cálculos e transições do sistema.
- `src/data/repo/contrato.ts`, `motor.ts` e `supabase.ts`: interface comum de persistência, implementação local e adaptador remoto. Essa separação permite manter as telas desacopladas da origem dos dados.
- `src/components/` e `src/pages/`: formulários, recepção, hóspedes, portal, permissões e filas fiscais; componentes reutilizam o contrato de repositório.
- `src/data/offline/`: organização de filas locais, envelopes criptográficos e mesclagem. A instalação PWA, o registro e a distribuição do service worker foram desativados nesta cópia.
- `api/_lib/`: validação de entradas, tratamento HTTP, limites de concorrência, autenticação e abstrações de dependência.
- `api/_lib/nfse/`: montagem e validação de documentos, tratamento de retorno, coordenação de emissão e cancelamento segundo contratos de integração. Os endpoints externos e credenciais não vêm configurados.
- `supabase/migrations/`: 32 arquivos de código SQL selecionados para leitura. A sequência está incompleta; não aplique essas migrações em um banco de dados.
- `tests/`: três arquivos de testes puros selecionados.

## Como a estrutura separa os fluxos

1. A interface recebe os dados de uma operação e encaminha ao contrato do repositório.
2. O domínio valida e transforma dados; a persistência concreta depende da implementação ativa.
3. O backend concentra autorização, validação, limites e tratamento de erros antes de delegar às dependências.
4. A emissão fiscal usa contratos e funções de integração separados do fluxo de apresentação. A cópia não configura nem executa emissões reais.

## Verificação desta seleção

A cópia técnica equivalente foi verificada em ambiente isolado Windows, sem conexão com serviços de produção: instalação offline com dependências verificadas, TypeScript frontend/backend e build Vite concluídos. Os três arquivos selecionados de testes foram transpilados e executados com Node: cinco casos passaram sem falhas. Não é uma validação integral do sistema nem uma auditoria conclusiva de segurança; a suíte completa não foi distribuída ou reexecutada.

## Limites e uso responsável

Esta é uma seleção sanitizada, não uma imagem de produção. Usa seed fictício gerado a partir do modelo de dados, fontes do sistema e um símbolo gráfico neutro. Foram retidos testes adicionais, migrações com operações ou dados que exigem revisão, scripts operacionais, o service worker original e materiais sem proveniência suficiente. Não contém configuração de produção, dados reais, histórico ou arquivos compilados.

Para estudar ou construir localmente, utilize dependências do arquivo de lock e mantenha o ambiente sem credenciais reais. Não conecte bancos, serviços fiscais ou ambientes de produção a esta cópia, nem execute as migrações incompletas. Alguns módulos preservam contratos de integração e links dinâmicos; utilize exclusivamente dados fictícios ao explorá-los. A validação de integração externa, o funcionamento PWA e o conjunto completo de testes não fazem parte desta entrega.

Não há declaração de licença permissiva sobre este material. Dependências externas mantêm suas respectivas licenças.
