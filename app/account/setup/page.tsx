import SetupFlow from '@/components/accounts/SetupFlow';

export const metadata = { title: 'Set up your account · The AI Atlas', robots: { index: false, follow: false } };

export default function SetupPage() {
  return (
    <main className="min-h-screen flex items-center justify-center px-6" style={{ paddingTop: 32, paddingBottom: 32 }}>
      <div className="acct-wrap acct-wrap--wide">
        <div className="acct-card">
          <SetupFlow />
        </div>
      </div>
    </main>
  );
}
