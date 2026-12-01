import { LegalPage, legalMetadata } from '@/features/legal/components/LegalPage'

export const generateMetadata = ({ params }: { params: Promise<{ locale: string }> }) => legalMetadata(params, 'terms')
export default function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  return <LegalPage params={params} doc="terms" />
}
