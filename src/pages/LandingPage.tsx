import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Globe,
  Mail,
  MapPin,
  PackageCheck,
  Phone,
  QrCode,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
} from 'lucide-react';
import { BrandLogo, LanguageSwitch, ThemeToggle } from '../components/BrandHeaderControls';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import type { SubscriptionPlan } from '../../shared/types';

export function LandingPage() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [annualBilling, setAnnualBilling] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contactForm, setContactForm] = useState({
    name: '',
    email: '',
    phone: '',
    societyName: '',
    message: '',
  });
  const [contactResult, setContactResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [submittingContact, setSubmittingContact] = useState(false);

  useEffect(() => {
    void apiFetch<{ plans: SubscriptionPlan[] }>('/api/public/bootstrap')
      .then((data) => setPlans(data.plans))
      .catch(() => {});
  }, []);

  const submitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingContact(true);
    setContactResult(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify(contactForm),
      });
      setContactResult({ ok: true, text: res.message });
      setContactForm({ name: '', email: '', phone: '', societyName: '', message: '' });
    } catch (err) {
      setContactResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to send message',
      });
    } finally {
      setSubmittingContact(false);
    }
  };

  const faqs = [
    {
      q:
        lang === 'hi'
          ? 'ParcelMate सुरक्षा गेट पर पार्सल की भीड़ कैसे कम करता है?'
          : 'How does ParcelMate eliminate parcel clutter at our security gate?',
      a:
        lang === 'hi'
          ? 'हर आने वाले पार्सल को रैक नंबर और फोटो के साथ 10 सेकंड में दर्ज किया जाता है। निवासी तुरंत डोरस्टेप स्लॉट चुनते हैं या स्वयं पिकअप पास से गेट पर लेकर जाते हैं।'
          : 'Security logs every parcel in under 10 seconds with a rack tag and live photograph. Residents immediately choose a doorstep time slot or collect via a fast QR/OTP pass, and automated reminders prevent unclaimed build-up.',
    },
    {
      q:
        lang === 'hi'
          ? 'क्या गलत व्यक्ति किसी और का पार्सल ले सकता है?'
          : 'Can someone accidentally collect another resident’s parcel?',
      a:
        lang === 'hi'
          ? 'नहीं। प्रत्येक हैंडओवर के लिए एक बार उपयोग होने वाले 6-अंकीय OTP या एक्सपायर होने वाले QR पास की आवश्यकता होती है, जिसे सुरक्षा या डिलीवरी स्टाफ सत्यापित करता है।'
          : 'No. Every handover—both doorstep delivery and gate self-pickup—requires a time-bound, single-use 6-digit OTP or expiring pickup QR pass tied exclusively to that parcel and resident.',
    },
    {
      q:
        lang === 'hi'
          ? 'क्या अन्य सोसाइटियों के निवासी हमारा डेटा देख सकते हैं?'
          : 'Is resident data and parcel photography isolated per society?',
      a:
        lang === 'hi'
          ? 'हाँ, ParcelMate मल्टी-टेनेंट सोसाइटी आइसोलेशन और निजी फोटो एक्सेस नियंत्रण का उपयोग करता है। कोई भी पार्सल फोटो सार्वजनिक नहीं होती।'
          : 'Yes. ParcelMate enforces strict society-level tenant isolation and private authenticated photo streaming. Residents only see their own parcels, and photos are never publicly exposed.',
    },
    {
      q:
        lang === 'hi'
          ? 'क्या ईमेल और WhatsApp सूचनाएं हिंदी में भी मिलती हैं?'
          : 'Are notifications and invoices supported in both English and Hindi?',
      a:
        lang === 'hi'
          ? 'जी हाँ। हर उपयोगकर्ता अपनी प्रोफ़ाइल में अंग्रेजी या हिंदी चुन सकता है और डैशबोर्ड, अलर्ट व PDF चालान उसी भाषा में दिखते हैं।'
          : 'Yes. Each user can select English or हिंदी independently in their profile. Dashboards, alerts, and GST PDF invoices adapt immediately.',
    },
  ];

  return (
    <div id="home" className="min-h-screen bg-[var(--pm-bg-primary)] text-[var(--pm-text-primary)]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 pm-surface border-b backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <a href="#home" aria-label="ParcelMate Home">
            <BrandLogo />
          </a>

          <nav className="hidden xl:flex items-center gap-6 text-sm font-medium pm-text-muted">
            <a href="#home" className="hover:text-[#FF6B00] transition-colors">{t('navHome')}</a>
            <a href="#features" className="hover:text-[#FF6B00] transition-colors">{t('navFeatures')}</a>
            <a href="#how-it-works" className="hover:text-[#FF6B00] transition-colors">{t('navHowItWorks')}</a>
            <a href="#societies" className="hover:text-[#FF6B00] transition-colors">{t('navForSocieties')}</a>
            <a href="#pricing" className="hover:text-[#FF6B00] transition-colors">{t('navPricing')}</a>
            <a href="#about" className="hover:text-[#FF6B00] transition-colors">{t('navAbout')}</a>
            <a href="#contact" className="hover:text-[#FF6B00] transition-colors">{t('navContact')}</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <LanguageSwitch compact />
            <ThemeToggle />
            <Link
              to="/login"
              className="px-3.5 py-2 rounded-xl text-sm font-semibold border border-[var(--pm-border)] hover:border-[#FF6B00] transition-colors"
            >
              {t('login')}
            </Link>
            <Link
              to="/register"
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold bg-[#FF6B00] hover:bg-[#e86000] text-white shadow-orange-sm transition-all"
            >
              {t('getStarted')}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[var(--pm-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FF6B00]/12 border border-[#FF6B00]/30 text-[#EA580C] dark:text-[#FF9F43] text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              {t('tagline')}
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.1]">
              {t('heroHeadline')}
            </h1>

            <p className="text-base sm:text-lg pm-text-muted max-w-xl leading-relaxed">
              {t('heroDesc')}
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate('/register')}
                className="px-6 py-3.5 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-bold text-sm shadow-orange-sm flex items-center gap-2 transition-all"
              >
                {t('getStarted')} <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/login?demo=true')}
                className="px-6 py-3.5 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-bg-card)] hover:border-[#FF6B00] font-bold text-sm flex items-center gap-2 transition-all"
              >
                {t('exploreDemo')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/register-society')}
                className="px-5 py-3.5 rounded-xl text-sm font-semibold text-[#EA580C] dark:text-[#FF9F43] hover:bg-[#FF6B00]/10 transition-all"
              >
                {t('registerSociety')} →
              </button>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[var(--pm-border)] max-w-lg">
              <div>
                <p className="text-2xl font-extrabold text-[#FF6B00]">100%</p>
                <p className="text-xs pm-text-muted">OTP & Photo Verified</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold">&lt; 10s</p>
                <p className="text-xs pm-text-muted">Gate Parcel Logging</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">5 Roles</p>
                <p className="text-xs pm-text-muted">Real-Time Synced</p>
              </div>
            </div>
          </div>

          {/* Hero Visual + Non-Obstructing Floating Status Cards */}
          <div className="lg:col-span-6 relative">
            <div className="rounded-3xl overflow-hidden border border-[var(--pm-border)] shadow-card bg-[#141414] relative">
              <img
                src="/assets/hero-parcelmate.jpg"
                alt="Delivery partner handing parcel to resident in modern gated community"
                className="w-full aspect-[16/10] object-cover object-[center_20%]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/15" />

              {/* Top corners compact pills (stay clear of subjects' faces) */}
              <div className="absolute top-3.5 left-3.5 bg-black/80 backdrop-blur-md border border-white/15 rounded-xl px-3 py-2 flex items-center gap-2 shadow-xl">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <div>
                  <p className="text-[11px] font-bold text-white leading-none">{t('chipReceived')}</p>
                  <p className="text-[10px] text-white/75 mt-0.5">PM-10025 · Rack B-02</p>
                </div>
              </div>

              <div className="absolute top-3.5 right-3.5 bg-black/80 backdrop-blur-md border border-[#FF6B00]/45 rounded-xl px-3 py-2 flex items-center gap-2 shadow-xl">
                <Clock className="w-3.5 h-3.5 text-[#FF9F43]" />
                <div>
                  <p className="text-[11px] font-bold text-white leading-none">{t('chipScheduled')}</p>
                  <p className="text-[10px] text-white/75 mt-0.5">06:30 PM – 08:30 PM</p>
                </div>
              </div>

              {/* Bottom bar pills */}
              <div className="absolute bottom-3.5 inset-x-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="bg-black/80 backdrop-blur-md border border-emerald-500/45 rounded-xl px-3 py-2 flex items-center gap-2 shadow-xl">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <div>
                    <p className="text-[11px] font-bold text-white leading-none">{t('chipOtpVerified')}</p>
                    <p className="text-[10px] text-white/75 mt-0.5">Flat A-304 · Single-Use</p>
                  </div>
                </div>

                <div className="bg-[#FF6B00] rounded-xl px-3.5 py-2 flex items-center gap-2 shadow-xl text-white">
                  <PackageCheck className="w-3.5 h-3.5" />
                  <span className="text-[11px] font-extrabold">{t('chipDelivered')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-10">
        <div className="max-w-2xl space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B00]">
            {t('navHowItWorks')}
          </span>
          <h2 className="text-3xl font-extrabold">From Gate Arrival to Safe Handover in 4 Steps</h2>
          <p className="text-sm pm-text-muted">
            Zero paper registers, zero missed deliveries, and complete accountability across security, staff, and residents.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              step: '01',
              icon: Camera,
              title: 'Gate Intake & Photo',
              desc: 'Security scans tracking info, snaps a live condition photo, assigns a storage rack, and triggers instant alerts.',
            },
            {
              step: '02',
              icon: Clock,
              title: 'Resident Chooses Method',
              desc: 'Residents inspect the parcel photo and pick a Doorstep Delivery slot or generate a Gate Self-Pickup QR/OTP pass.',
            },
            {
              step: '03',
              icon: Truck,
              title: 'Smart Dispatch or Pickup',
              desc: 'Society delivery staff group runs tower-wise and floor-wise, or security verifies the resident’s expiring pickup pass.',
            },
            {
              step: '04',
              icon: ShieldCheck,
              title: 'OTP Handover & Receipt',
              desc: 'Single-use OTP locks out fraud. Optional proof-of-delivery photo updates all dashboards in real time.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="pm-card p-6 space-y-4 hover:border-[#FF6B00]/50 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-2xl bg-[#FF6B00]/15 text-[#FF6B00] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-2xl font-extrabold opacity-20">{item.step}</span>
                </div>
                <h3 className="font-bold text-lg">{item.title}</h3>
                <p className="text-sm pm-text-muted leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Key Features */}
      <section id="features" className="pm-surface border-y py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B00]">
                {t('navFeatures')}
              </span>
              <h2 className="text-3xl font-extrabold">Built Like Real PropTech Infrastructure</h2>
            </div>
            <Link to="/login?demo=true" className="text-sm font-bold text-[#FF6B00] hover:underline">
              Try all 5 role dashboards →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                icon: Camera,
                title: 'Private Parcel Photo Custody',
                desc: 'Camera capture, damage evidence photos, and handover proof stored behind strict role & society authorization.',
              },
              {
                icon: QrCode,
                title: 'QR Labels & Expiring OTP Passes',
                desc: 'Printable rack QR labels, live camera QR scanning, and rate-limited single-use OTP verification.',
              },
              {
                icon: Clock,
                title: 'Automated Unclaimed Alerts',
                desc: 'Configurable 6h, 12h, 24h, 48h, and 72h escalation bands with Green/Yellow/Orange/Red inventory badges.',
              },
              {
                icon: Globe,
                title: 'Complete English & हिंदी Support',
                desc: 'Instant bilingual switching across dashboards, tracking statuses, alerts, and downloadable PDF invoices.',
              },
              {
                icon: ShieldCheck,
                title: 'Eligibility & COD Policy Engine',
                desc: 'Automatically flag oversized, heavy, restricted, or high-COD packages for gate collection per society policy.',
              },
              {
                icon: Building2,
                title: 'GST PDF Billing & Subscriptions',
                desc: 'Automated society subscription invoices with 18% GST breakdown, payment recording, and instant PDF generation.',
              },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="pm-card p-6 space-y-3">
                  <Icon className="w-6 h-6 text-[#FF6B00]" />
                  <h3 className="font-bold text-base">{f.title}</h3>
                  <p className="text-sm pm-text-muted leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Benefits by Stakeholder */}
      <section id="societies" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B00]">
            {t('navForSocieties')}
          </span>
          <h2 className="text-3xl font-extrabold">Designed for Every Member of Your Community</h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="pm-card p-6 space-y-4 border-t-4 border-t-[#FF6B00]">
            <Users className="w-7 h-7 text-[#FF6B00]" />
            <h3 className="text-xl font-bold">Benefits for Residents</h3>
            <ul className="space-y-2.5 text-sm pm-text-muted">
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" /> Receive doorstep deliveries only when you are actually home.</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" /> View real photos of your package before accepting or opening.</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" /> Toggle Vacation Mode or pick up directly at the gate via QR pass.</li>
            </ul>
          </div>

          <div className="pm-card p-6 space-y-4 border-t-4 border-t-amber-500">
            <ShieldCheck className="w-7 h-7 text-amber-400" />
            <h3 className="text-xl font-bold">Benefits for Security Teams</h3>
            <ul className="space-y-2.5 text-sm pm-text-muted">
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" /> Replace chaotic logbooks with fast tablet/phone photo intake.</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" /> Record pre-existing box damage immediately to prevent disputes.</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" /> Verify resident pickups & staff handovers with zero guesswork.</li>
            </ul>
          </div>

          <div className="pm-card p-6 space-y-4 border-t-4 border-t-blue-500">
            <Building2 className="w-7 h-7 text-blue-400" />
            <h3 className="text-xl font-bold">Benefits for Society Management</h3>
            <ul className="space-y-2.5 text-sm pm-text-muted">
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" /> Keep lobby spaces clean with automated unclaimed escalation.</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" /> Track tower volume, staff SLA, and complaint resolution live.</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" /> Export audit trails, reports, and GST subscription invoices anytime.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Subscription Pricing */}
      <section id="pricing" className="pm-surface border-y py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B00]">
                {t('navPricing')}
              </span>
              <h2 className="text-3xl font-extrabold mt-1">Simple B2B Society Subscriptions</h2>
              <p className="text-xs pm-text-muted mt-1">{t('illustrativePricing')}</p>
            </div>

            <div className="inline-flex rounded-xl border border-[var(--pm-border)] bg-[var(--pm-bg-elevated)] p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setAnnualBilling(false)}
                className={`px-4 py-2 rounded-lg transition-colors ${!annualBilling ? 'bg-[#FF6B00] text-white' : 'pm-text-muted'}`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setAnnualBilling(true)}
                className={`px-4 py-2 rounded-lg transition-colors ${annualBilling ? 'bg-[#FF6B00] text-white' : 'pm-text-muted'}`}
              >
                Annual (Save ~17%)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((plan) => {
              const price = annualBilling ? plan.annualPriceInr : plan.monthlyPriceInr;
              const feats = lang === 'hi' ? plan.featuresHi : plan.features;
              return (
                <div
                  key={plan.id}
                  className={`pm-card p-6 flex flex-col justify-between space-y-6 ${
                    plan.isPopular ? 'border-[#FF6B00] ring-1 ring-[#FF6B00]/40' : ''
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xl font-extrabold">{lang === 'hi' ? plan.nameHi : plan.name}</h3>
                      {plan.isPopular && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#FF6B00] text-white text-[11px] font-bold">
                          Most Popular
                        </span>
                      )}
                    </div>
                    <p className="text-xs pm-text-muted">{lang === 'hi' ? plan.taglineHi : plan.tagline}</p>
                    <div className="pt-2">
                      <span className="text-4xl font-extrabold">₹{price.toLocaleString('en-IN')}</span>
                      <span className="text-xs pm-text-muted"> / {annualBilling ? 'year' : 'month'}</span>
                    </div>
                    <ul className="space-y-2.5 text-sm pt-2">
                      {feats.map((ft) => (
                        <li key={ft} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" />
                          <span className="pm-text-muted">{ft}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/register-society?plan=${plan.id}`)}
                    className={`w-full py-3 rounded-xl font-bold text-sm transition-colors ${
                      plan.isPopular
                        ? 'bg-[#FF6B00] hover:bg-[#e86000] text-white'
                        : 'border border-[var(--pm-border)] hover:border-[#FF6B00]'
                    }`}
                  >
                    {t('registerSociety')}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* About Us + FAQs */}
      <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 space-y-4">
          <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B00]">{t('navAbout')}</span>
          <h2 className="text-3xl font-extrabold">Built for India’s Fast-Growing Gated Communities</h2>
          <p className="text-sm pm-text-muted leading-relaxed">
            Every evening across Bengaluru, Mumbai, Hyderabad, Pune, and NCR, thousands of courier packages crowd apartment security cabins. ParcelMate transforms chaotic gate piles into an effortless, transparent, bilingual workflow trusted by residents, guards, and RWAs.
          </p>
          <div className="pm-card p-5 space-y-2">
            <p className="text-sm font-bold">{t('altTagline')}</p>
            <p className="text-xs pm-text-muted">
              Multi-tenant data isolation · Private photo custody · Real-time cross-role updates
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          <h3 className="text-xl font-extrabold mb-3">Frequently Asked Questions</h3>
          {faqs.map((f, idx) => (
            <div key={f.q} className="pm-card overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full px-5 py-4 flex items-center justify-between text-left font-bold text-sm"
              >
                <span>{f.q}</span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 transition-transform ${openFaq === idx ? 'rotate-180 text-[#FF6B00]' : ''}`}
                />
              </button>
              {openFaq === idx && (
                <div className="px-5 pb-4 text-sm pm-text-muted leading-relaxed border-t border-[var(--pm-border)] pt-3">
                  {f.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="pm-surface border-t py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5 space-y-5">
            <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B00]">{t('navContact')}</span>
            <h2 className="text-3xl font-extrabold">Bring ParcelMate to Your Society</h2>
            <p className="text-sm pm-text-muted">
              Book an onboarding walkthrough for your RWA, facility manager, or multi-tower township.
            </p>
            <div className="space-y-3 text-sm">
              <p className="flex items-center gap-3 pm-text-muted"><Mail className="w-4 h-4 text-[#FF6B00]" /> hello@parcelmate.in</p>
              <p className="flex items-center gap-3 pm-text-muted"><Phone className="w-4 h-4 text-[#FF6B00]" /> +91 80 4120 8899</p>
              <p className="flex items-center gap-3 pm-text-muted"><MapPin className="w-4 h-4 text-[#FF6B00]" /> Indiranagar, Bengaluru · India</p>
            </div>
          </div>

          <form onSubmit={submitContact} className="lg:col-span-7 pm-card p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                required
                placeholder="Your Full Name"
                value={contactForm.name}
                onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                className="pm-input px-4 py-3 rounded-xl text-sm"
              />
              <input
                type="email"
                required
                placeholder="Email Address"
                value={contactForm.email}
                onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                className="pm-input px-4 py-3 rounded-xl text-sm"
              />
              <input
                type="tel"
                placeholder="Mobile Number"
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                className="pm-input px-4 py-3 rounded-xl text-sm"
              />
              <input
                type="text"
                placeholder="Apartment / Society Name"
                value={contactForm.societyName}
                onChange={(e) => setContactForm({ ...contactForm, societyName: e.target.value })}
                className="pm-input px-4 py-3 rounded-xl text-sm"
              />
            </div>
            <textarea
              required
              rows={4}
              placeholder="Tell us about your towers, number of flats, or requirements..."
              value={contactForm.message}
              onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
              className="pm-input w-full px-4 py-3 rounded-xl text-sm"
            />
            {contactResult && (
              <p className={`text-sm font-semibold ${contactResult.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                {contactResult.text}
              </p>
            )}
            <button
              type="submit"
              disabled={submittingContact}
              className="px-6 py-3 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-bold text-sm disabled:opacity-60"
            >
              {submittingContact ? 'Sending...' : 'Send Inquiry'}
            </button>
          </form>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--pm-border)] py-8 px-4 sm:px-6 text-xs pm-text-muted">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo compact />
            <span>© {new Date().getFullYear()} ParcelMate Technologies Pvt. Ltd. · {t('tagline')}</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-[#FF6B00]">{t('login')}</Link>
            <Link to="/register" className="hover:text-[#FF6B00]">{t('getStarted')}</Link>
            <Link to="/register-society" className="hover:text-[#FF6B00]">{t('registerSociety')}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
