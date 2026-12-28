/** Chat, with item details in a sheet on top (see @sheet) */
export default function ChatLayout({ children, sheet }: { children: React.ReactNode; sheet: React.ReactNode }) {
  return <>{children}{sheet}</>;
}
