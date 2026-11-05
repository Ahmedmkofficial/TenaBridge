export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-6 text-center sm:p-12">
      <div className="max-w-2xl space-y-4">
        <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
          TenaBridge
        </h1>
        <p className="text-lg text-zinc-600 dark:text-zinc-400 sm:text-xl">
          Offline-first community pharmacy network and medication adherence platform for chronic
          care.
        </p>
      </div>
    </main>
  );
}
