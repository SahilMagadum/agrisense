import { Info, Leaf, ShieldCheck, Sprout } from "lucide-react";
import { GlassCard } from "../components/GlassCard";

export default function About() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#202820]">How AgriSense helps</h1>
        <p className="mt-1 text-sm text-[#737B73]">
          Simple answers from your field details, with an honest note when we
          are not sure.
        </p>
      </div>

      <GlassCard title="What you can do here" subtitle="Three easy steps">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="stat-card">
            <span className="chip">1</span>
            <h2 className="mt-3 text-sm font-semibold text-[#202820]">
              Add your readings
            </h2>
            <p className="subtle mt-1">
              Enter soil and weather details. Leave a blank if you do not have a
              reading, or mark it as old or unreliable.
            </p>
          </div>
          <div className="stat-card">
            <span className="chip">2</span>
            <h2 className="mt-3 text-sm font-semibold text-[#202820]">
              Check a leaf photo
            </h2>
            <p className="subtle mt-1">
              Upload a clear photo of one leaf to see possible diseases. This is
              a separate check from the crop advice.
            </p>
          </div>
          <div className="stat-card">
            <span className="chip">3</span>
            <h2 className="mt-3 text-sm font-semibold text-[#202820]">
              Get a clear answer
            </h2>
            <p className="subtle mt-1">
              See the crop suggestion, how sure we are, and which readings were
              filled in for you.
            </p>
          </div>
        </div>
      </GlassCard>

      <GlassCard
        title="When information is missing"
        subtitle="Real fields have gaps — we work with what you have"
        badge={<Sprout className="h-4 w-4 text-[#245C40]" />}
      >
        <div className="space-y-3 text-sm leading-relaxed text-[#202820]">
          <p>
            If a reading is missing, late or old, AgriSense carefully fills the
            gap using the other details you gave. Filled-in values are always
            labelled, so you never mistake them for measurements you took.
          </p>
          <p>
            If too many readings are missing, we will not guess. We will tell
            you we are not sure and suggest checking with a local expert.
          </p>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <GlassCard
          title="What the confidence means"
          subtitle="A guide, not a promise"
          badge={<ShieldCheck className="h-4 w-4 text-[#245C40]" />}
        >
          <p className="text-sm leading-relaxed text-[#202820]">
            Each crop suggestion carries a simple confidence label: high,
            medium, low, or not sure. These labels come from past checks stored
            in this app. They help you decide how much to trust an answer — they
            are a guide, not a promise for your field.
          </p>
        </GlassCard>

        <GlassCard
          title="Leaf photo check"
          subtitle="What it can and cannot tell you"
          badge={<Leaf className="h-4 w-4 text-[#245C40]" />}
        >
          <p className="text-sm leading-relaxed text-[#202820]">
            The photo check recognises common diseases for the crops it knows.
            It does not cover every crop or every disease, and it is not a lab
            test. A clear photo of a single leaf works best.
          </p>
        </GlassCard>
      </div>

      <div className="callout flex items-start gap-3">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#245C40]" />
        <span>
          AgriSense is a guide to support your decisions. It does not replace
          advice from a local agronomist, extension officer, or lab test.
        </span>
      </div>
    </div>
  );
}
