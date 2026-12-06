import { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCMS } from "@/lib/cms-store";
import clinicProfiles from "@/data/islamabad-clinics-seo.json";
import { Navigation } from "@/components/portfolio/Navigation";
import { Footer } from "@/components/portfolio/Footer";
import { FloatingActionBar } from "@/components/portfolio/FloatingActionBar";
import { BookingModal } from "@/components/portfolio/BookingModal";
import { Button } from "@/components/ui/button";
import {
  MapPin,
  Clock,
  Phone,
  CheckCircle2,
  CalendarClock,
  Navigation as NavIcon,
  ShieldCheck,
  ChevronRight,
  HelpCircle,
  BookOpen,
} from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";

export const Route = createFileRoute("/islamabad/$slug")({
  component: IslamabadClinicPage,
});

function IslamabadClinicPage() {
  const { slug } = Route.useParams();
  const { data, getWhatsAppUrl } = useCMS();
  const { hero, services = [], articles = [], contact } = data;

  const [bookingOpen, setBookingOpen] = useState(false);

  const profile = clinicProfiles.find((c) => c.slug === slug);
  const otherClinics = clinicProfiles.filter((c) => c.slug !== slug);

  useEffect(() => {
    if (!profile) return;

    document.title = profile.pageTitle;
    const canonical = `https://farhanbadshah.com/islamabad/${profile.slug}`;

    const setMeta = (
      attr: "name" | "property",
      key: string,
      content: string,
    ) => {
      let el = document.querySelector(
        `meta[${attr}="${key}"]`,
      ) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = content;
    };

    const setLink = (rel: string, href: string) => {
      let el = document.querySelector(
        `link[rel="${rel}"]`,
      ) as HTMLLinkElement | null;
      if (!el) {
        el = document.createElement("link");
        el.rel = rel;
        document.head.appendChild(el);
      }
      el.href = href;
    };

    setMeta("name", "description", profile.metaDescription);
    setMeta(
      "name",
      "keywords",
      `physiotherapist in ${profile.sector}, best physiotherapist in Islamabad, ${profile.clinicName} physiotherapist, Dr Farhan Badshah, ${profile.nearbySectors.join(", ")}`,
    );
    setLink("canonical", canonical);

    setMeta("property", "og:type", "website");
    setMeta("property", "og:title", profile.pageTitle);
    setMeta("property", "og:description", profile.metaDescription);
    setMeta("property", "og:url", canonical);
    setMeta("property", "og:image", "https://farhanbadshah.com/doc-farhan.png");

    let scriptEl = document.getElementById(
      "clinic-schema-jsonld",
    ) as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement("script");
      scriptEl.id = "clinic-schema-jsonld";
      scriptEl.type = "application/ld+json";
      document.head.appendChild(scriptEl);
    }

    scriptEl.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "MedicalClinic",
          "@id": `${canonical}#clinic`,
          name: `${hero.name} @ ${profile.clinicName} (${profile.sector})`,
          description: profile.metaDescription,
          url: canonical,
          image: "https://farhanbadshah.com/doc-farhan.png",
          telephone: profile.phone,
          priceRange: "$$",
          medicalSpecialty: "Physiotherapy",
          address: {
            "@type": "PostalAddress",
            streetAddress: profile.address,
            addressLocality: "Islamabad",
            addressRegion: "Islamabad Capital Territory",
            postalCode: "44000",
            addressCountry: "PK",
          },
          geo: {
            "@type": "GeoCoordinates",
            latitude: profile.geo.latitude,
            longitude: profile.geo.longitude,
          },
          areaServed: profile.nearbySectors,
          openingHoursSpecification: [
            {
              "@type": "OpeningHoursSpecification",
              dayOfWeek: [
                "Monday",
                "Tuesday",
                "Wednesday",
                "Thursday",
                "Friday",
                "Saturday",
              ],
              opens: profile.opens,
              closes: profile.closes,
            },
          ],
          hasMap: profile.mapsUrl,
        },
        {
          "@type": "FAQPage",
          mainEntity: profile.faqs.map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: { "@type": "Answer", text: f.answer },
          })),
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: "Home",
              item: "https://farhanbadshah.com/",
            },
            {
              "@type": "ListItem",
              position: 2,
              name: "Islamabad Clinics",
              item: "https://farhanbadshah.com/#locations",
            },
            {
              "@type": "ListItem",
              position: 3,
              name: profile.sector,
              item: canonical,
            },
          ],
        },
      ],
    });

    return () => {
      document.title = `${hero.name} | Best Physiotherapist in Islamabad | Sports & MSK Rehab Specialist`;
    };
  }, [profile, hero]);

  if (!profile) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <Navigation onOpenBooking={() => setBookingOpen(true)} />
        <main className="flex-1 flex flex-col items-center justify-center px-4 py-24 text-center space-y-4">
          <h1 className="font-display text-3xl font-bold">
            Clinic Location Not Found
          </h1>
          <Link
            to="/"
            className="rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-white"
          >
            Back to Home
          </Link>
        </main>
        <Footer onOpenBooking={() => setBookingOpen(true)} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Navigation onOpenBooking={() => setBookingOpen(true)} />

      <main className="flex-1 pb-24">
        <section className="border-b border-border/50 bg-slate-50/70 py-3">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 flex items-center justify-between text-xs text-muted-foreground">
            <nav className="flex items-center gap-1.5" aria-label="Breadcrumb">
              <Link to="/" className="hover:text-primary font-medium">
                Home
              </Link>
              <ChevronRight size={13} />
              <a href="/#locations" className="hover:text-primary font-medium">
                Islamabad Clinics
              </a>
              <ChevronRight size={13} />
              <span className="text-foreground font-semibold">
                {profile.sector}
              </span>
            </nav>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 pt-10 sm:px-6 md:pt-14 space-y-10">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3.5 py-1 text-xs font-bold text-primary">
              <MapPin size={13} /> {profile.sector}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-foreground leading-[1.15]">
              {profile.h1}
            </h1>
            <p className="text-lg text-slate-600 leading-relaxed max-w-3xl">
              {profile.intro}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button
                onClick={() => setBookingOpen(true)}
                size="lg"
                className="rounded-full bg-primary text-white font-bold px-7 shadow-lg shadow-primary/25"
              >
                <CalendarClock className="mr-2 h-4 w-4" /> Book at{" "}
                {profile.clinicName}
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="rounded-full border-[#25D366] text-[#25D366] hover:bg-[#25D366]/10 font-bold px-6"
              >
                <a
                  href={getWhatsAppUrl(
                    `Hello Dr. Farhan, I would like to book a physiotherapy appointment at ${profile.clinicName} (${profile.sector}).`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FaWhatsapp className="mr-2 h-4 w-4" /> WhatsApp Clinic
                </a>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="rounded-full px-6 font-semibold"
              >
                <a href={profile.mapsUrl} target="_blank" rel="noreferrer">
                  <NavIcon className="mr-2 h-4 w-4" /> Google Maps Directions
                </a>
              </Button>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-border/60 bg-card p-6 shadow-sm space-y-4">
              <h2 className="font-display text-xl font-bold text-foreground">
                Clinic Details & Timings
              </h2>
              <div className="space-y-3 text-sm text-slate-700">
                <p className="flex items-start gap-2.5">
                  <MapPin size={17} className="text-primary mt-0.5 shrink-0" />
                  <span>
                    <strong>Address:</strong> {profile.address}
                  </span>
                </p>
                <p className="flex items-start gap-2.5">
                  <Clock size={17} className="text-primary mt-0.5 shrink-0" />
                  <span>
                    <strong>Timings:</strong> {profile.timing} ({profile.days})
                  </span>
                </p>
                <p className="flex items-start gap-2.5">
                  <Phone size={17} className="text-primary mt-0.5 shrink-0" />
                  <span>
                    <strong>Direct Phone / WhatsApp:</strong>{" "}
                    <a
                      href={contact.phoneHref}
                      className="font-semibold text-primary hover:underline"
                    >
                      {profile.phone}
                    </a>
                  </span>
                </p>
                <p className="flex items-start gap-2.5">
                  <ShieldCheck
                    size={17}
                    className="text-primary mt-0.5 shrink-0"
                  />
                  <span>
                    <strong>Licenses:</strong> CORU (Ireland), SCFHS (Saudi
                    Arabia), AHPC (Pakistan)
                  </span>
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-border/60 bg-card p-6 shadow-sm space-y-4">
              <h2 className="font-display text-xl font-bold text-foreground">
                Why Choose This Clinic?
              </h2>
              <ul className="space-y-2.5 text-sm text-slate-700">
                {profile.highlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2
                      size={16}
                      className="text-primary mt-0.5 shrink-0"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-2xl border border-border/60 bg-slate-50/70 p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-foreground">
              Areas & Sectors Served Near {profile.clinicName}
            </h2>
            <div className="flex flex-wrap gap-2">
              {profile.nearbySectors.map((sector) => (
                <span
                  key={sector}
                  className="rounded-full border border-primary/20 bg-white px-3.5 py-1 text-xs font-semibold text-slate-800"
                >
                  Physiotherapist near {sector}
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="font-display text-2xl font-bold text-foreground">
              Conditions & Treatments Available
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {services.slice(0, 6).map((srv) => (
                <div
                  key={srv.id}
                  className="rounded-xl border border-border/60 bg-card p-4 space-y-1.5"
                >
                  <h3 className="font-display text-sm font-bold text-foreground">
                    {srv.title}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {srv.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="font-display text-2xl font-bold text-foreground">
              Frequently Asked Questions — {profile.sector}
            </h2>
            <div className="space-y-3">
              {profile.faqs.map((faq, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-primary/20 bg-slate-50/60 p-4 space-y-1.5"
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-foreground">
                    <HelpCircle size={16} className="text-primary shrink-0" />
                    <span>{faq.question}</span>
                  </div>
                  <p className="text-sm text-slate-700 pl-6">{faq.answer}</p>
                </div>
              ))}
            </div>
          </div>

          {articles.length > 0 && (
            <div className="space-y-4 pt-2">
              <h2 className="font-display text-2xl font-bold text-foreground flex items-center gap-2">
                <BookOpen size={20} className="text-primary" /> Patient Guides
              </h2>
              <div className="grid gap-4 sm:grid-cols-3">
                {articles.slice(0, 3).map((art) => (
                  <Link
                    key={art.id}
                    to="/articles/$slug"
                    params={{ slug: art.slug || art.id }}
                    className="rounded-xl border border-border/60 bg-card p-4 hover:border-primary/40 transition-colors space-y-1.5"
                  >
                    <span className="text-[11px] font-bold text-primary">
                      {art.category}
                    </span>
                    <h3 className="font-display text-sm font-bold text-foreground line-clamp-2">
                      {art.title}
                    </h3>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-border/60 bg-muted/30 p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-foreground">
              Other Islamabad Clinic Locations
            </h2>
            <div className="flex flex-wrap gap-3">
              {otherClinics.map((c) => (
                <Link
                  key={c.slug}
                  to="/islamabad/$slug"
                  params={{ slug: c.slug }}
                  className="rounded-full border border-primary/25 bg-white px-4 py-2 text-xs font-bold text-primary hover:bg-primary/5 transition-colors"
                >
                  {c.clinicName} ({c.sector}) — {c.timing}
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer onOpenBooking={() => setBookingOpen(true)} />
      <FloatingActionBar onOpenBooking={() => setBookingOpen(true)} />
      <BookingModal
        isOpen={bookingOpen}
        onClose={() => setBookingOpen(false)}
        preselectedClinic={profile.clinicName}
      />
    </div>
  );
}
