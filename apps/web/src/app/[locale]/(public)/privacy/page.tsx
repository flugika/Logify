import { LegalPage, legalMetadata } from '@/features/legal/components/LegalPage'

export const generateMetadata = ({ params }: { params: Promise<{ locale: string }> }) => legalMetadata(params, 'privacy')
export default function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  return <LegalPage params={params} doc="privacy" />
}
