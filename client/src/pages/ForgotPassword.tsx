import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Mail, ArrowLeft, CheckCircle, Home } from "lucide-react";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Verzoek mislukt");
      } else {
        setSuccess(true);
      }
    } catch {
      setError("Verbindingsfout. Probeer het opnieuw.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-cream flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Logo */}
        <div className="text-center">
          <Link href="/">
            <div className="inline-flex items-center gap-2 text-stone-800 hover:text-stone-600 transition-colors">
              <img src="/manus-storage/comfortabel-logo_8c90d4c3.png" alt="Comfortabel — zorgeloos wonen" className="h-10 w-auto max-w-[150px] object-contain sm:h-12 sm:max-w-[180px]" />
            </div>
          </Link>
        </div>

        <Card className="shadow-lg border-0">
          <CardHeader className="space-y-1 pb-4">
            <div className="flex items-center justify-center w-12 h-12 rounded-full bg-brand-light/30 mx-auto mb-2">
              <Mail className="w-6 h-6 text-brand-heading" />
            </div>
            <CardTitle className="text-2xl font-bold text-center text-stone-800">
              Wachtwoord vergeten
            </CardTitle>
            <CardDescription className="text-center text-stone-500">
              Voer uw e-mailadres in om een resetlink aan te vragen
            </CardDescription>
          </CardHeader>

          <CardContent>
            {success ? (
              <div className="space-y-4">
                <div className="flex flex-col items-center gap-3 py-4">
                  <CheckCircle className="w-12 h-12 text-green-500" />
                  <p className="text-center text-stone-700 font-medium">Verzoek ontvangen</p>
                  <p className="text-center text-stone-500 text-sm">
                    Als dit e-mailadres bij ons bekend is, wordt een resetlink aangemaakt. Gebruik bij vragen het bestaande contactkanaal met de beheerder.
                  </p>
                </div>


                <Link href="/login">
                  <Button variant="outline" className="w-full rounded-full">
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Terug naar inloggen
                  </Button>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <Alert id="forgot-password-error" role="alert" variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <div className="space-y-2">
                  <label htmlFor="email" className="text-sm font-medium text-stone-700">E-mailadres</label>
                  <Input
                    id="email"
                    type="email"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "forgot-password-error" : undefined}
                    placeholder="uw@emailadres.nl"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    className="border-stone-200 focus:border-brand-deep"
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full bg-brand-blue hover:bg-brand-hover text-white font-semibold rounded-full"
                  disabled={loading}
                >
                  {loading ? "Bezig..." : "Resetlink aanvragen"}
                </Button>

                <div className="text-center">
                  <Link href="/login">
                    <span className="text-sm text-stone-500 hover:text-stone-700 cursor-pointer inline-flex items-center gap-1">
                      <ArrowLeft className="w-3 h-3" />
                      Terug naar inloggen
                    </span>
                  </Link>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
