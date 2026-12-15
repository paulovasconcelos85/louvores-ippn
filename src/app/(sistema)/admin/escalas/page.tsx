import { redirect } from 'next/navigation';

// A lista antiga de escalas virou a central /escalas (ver, criar, compartilhar,
// montar equipe). Links e favoritos antigos chegam lá; ?nova=1 abre a criação.
export default async function EscalasAntigas({
  searchParams,
}: {
  searchParams: Promise<{ [chave: string]: string | string[] | undefined }>;
}) {
  const { nova } = await searchParams;
  redirect(nova ? '/escalas?nova=1' : '/escalas');
}
