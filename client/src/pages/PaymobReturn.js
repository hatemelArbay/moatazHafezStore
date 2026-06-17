import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiRequest } from "../api/client";
import Button from "../components/Button";
import LoadingSpinner from "../components/ui/LoadingSpinner";

export default function PaymobReturn() {
  const [params] = useSearchParams();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function finalizePayment() {
      try {
        const payload = Object.fromEntries(params.entries());
        const response = await apiRequest("/api/orders/paymob/finalize", {
          method: "POST",
          body: payload,
        });
        const redirectUrl = response?.data?.redirect_url;
        if (!redirectUrl) throw new Error("Payment completed, but no redirect link was returned.");
        if (active) window.location.replace(redirectUrl);
      } catch (finalizeError) {
        if (active) setError(finalizeError.message || "Payment confirmation failed.");
      }
    }

    finalizePayment();
    return () => {
      active = false;
    };
  }, [params]);

  return (
    <section className="section download-page">
      <div className="container">
        {!error ? (
          <LoadingSpinner label="Confirming payment" />
        ) : (
          <div className="download-status glass-card">
            <span className="eyebrow">Payment confirmation</span>
            <h1>We could not finish the redirect</h1>
            <p>{error}</p>
            <div className="ebook-actions">
              <Button to="/account">Open Account</Button>
              <Button to="/shop" variant="secondary">Back to Shop</Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
