import { useEffect } from "react";

/**
 * Shown in the phone's browser when Google returns a sign-in that the Kafi Android app started.
 * It hands Google's answer to the app through the kafi:// link; the button is there because some
 * browsers only open an app after a tap.
 */
export function AuthHandoff({ appUrl }: { appUrl: string }) {
  useEffect(() => {
    window.location.replace(appUrl);
  }, [appUrl]);

  return (
    <main className="auth-handoff">
      <h1 className="auth-handoff__title">Kembali ke aplikasi Kafi</h1>
      <p className="auth-handoff__text">
        Kamu sudah masuk dengan Google. Ketuk tombol di bawah kalau aplikasi Kafi belum terbuka.
      </p>
      <a className="sync-google-btn auth-handoff__btn" href={appUrl}>
        Buka Kafi
      </a>
      <p className="auth-handoff__text">Setelah Kafi terbuka, halaman ini boleh ditutup.</p>
    </main>
  );
}
