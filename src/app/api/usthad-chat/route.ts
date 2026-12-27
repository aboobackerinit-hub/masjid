import { NextResponse, type NextRequest } from "next/server";
import {
  getAcademyContactSettings,
  getCategories,
  getPublishedCourses,
  type Course,
} from "@/lib/courses";
import { buildWhatsappChatUrl, formatDisplayWhatsappNumber } from "@/lib/whatsapp";

export const runtime = "nodejs";

type ChatHistoryItem = {
  role: "user" | "assistant";
  text: string;
};

type ChatActionLink = {
  label: string;
  href: string;
  external?: boolean;
};

// Lightweight per-process rate limiter (max 20 requests / minute / IP)
const rateBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - 60_000;
  const recent = (rateBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= 20) {
    rateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets) {
      if (!v.some((ts) => ts > cutoff)) rateBuckets.delete(k);
    }
  }
  return false;
}

function containsAny(text: string, words: string[]) {
  return words.some((word) => text.includes(word));
}

function buildFallbackAssistantReply({
  question,
  courses,
  categoryNames,
  displayPhone,
  whatsappUrl,
  supportEmail,
}: {
  question: string;
  courses: Course[];
  categoryNames: string[];
  displayPhone: string;
  whatsappUrl: string;
  supportEmail: string;
}): { reply: string; links: ChatActionLink[] } {
  const q = question.toLowerCase();

  // Check if user asks about a specific published course
  const matchedCourses = courses.filter((c) => {
    const titleLower = c.title.toLowerCase();
    const tokens = q.split(/[\s,?.!:/]+/).filter((t) => t.length >= 3);
    return titleLower.includes(q) || tokens.some((tok) => titleLower.includes(tok));
  });

  if (matchedCourses.length > 0 && containsAny(q, ["course", "class", "details", "fee", "join", "enroll", "kithaab", "syllabus", "thahfeez", "tajwid", "arabic", "quran", "qur", "കോഴ്സ്", "ക്ലാസ്", "ഫീസ്"])) {
    const top = matchedCourses.slice(0, 3);
    const listText = top
      .map((c) => `• ${c.title} (${c.language || "Online"} · ${c.level || "All levels"})${c.summary ? ` — ${c.summary}` : ""}`)
      .join("\n");
    return {
      reply: `Masjid Academy-യിൽ ഈ കോഴ്സ്/വിഷയങ്ങൾ ലഭ്യമാണ്:\n\n${listText}\n\nഓരോ കോഴ്സ് പേജിലും നിങ്ങൾക്ക് 1:1, 1:2, 1:3, അല്ലെങ്കിൽ 1:5 റേഷ്യോയും അനുയോജ്യമായ സമയവും തിരഞ്ഞെടുത്ത് നേരിട്ട് WhatsApp വഴി അഡ്മിഷൻ നേടാം.`,
      links: [
        ...top.map((c) => ({ label: `Open ${c.title}`, href: `/courses/${c.slug}` })),
        { label: `WhatsApp Admissions · ${displayPhone}`, href: whatsappUrl, external: true },
      ],
    };
  }

  if (containsAny(q, ["course", "subject", "syllabus", "program", "learn", "free", "കോഴ്സ്", "പഠിക്ക", "വിഷയ", "സൗജന്യ"])) {
    const preview = courses.slice(0, 5).map((c) => `• ${c.title} (${c.language})`).join("\n");
    const catText = categoryNames.length ? `വിഭാഗങ്ങൾ: ${categoryNames.join(", ")}.` : "";
    return {
      reply: courses.length
        ? `ഞങ്ങളുടെ നിലവിലെ കോഴ്സുകൾ (${courses.length} എണ്ണം):\n\n${preview}\n\n${catText}\nകൂടുതൽ കോഴ്സുകളും സിലബസും കാണാൻ Courses പേജ് തുറക്കാം.`
        : "Masjid Academy-യിൽ Qur'an, Tajwid, Arabic, Islamic Studies തുടങ്ങിയ കോഴ്സുകൾ ഓൺലൈനായി പഠിക്കാം. കോഴ്സ് കാറ്റലോഗ് ഉടൻ അപ്‌ഡേറ്റ് ചെയ്യുന്നതാണ്.",
      links: [
        { label: "Explore Courses", href: "/courses" },
        { label: "Free Classes", href: "/free-classes" },
        { label: "Join Now", href: "/register" },
      ],
    };
  }

  if (containsAny(q, ["fee", "fees", "price", "cost", "ratio", "1:1", "1:2", "1:3", "1:5", "admit", "admission", "join", "enroll", "register", "timing", "time", "ഫീസ്", "പൈസ", "റേഷ്യോ", "ചേരാൻ", "അഡ്മിഷൻ", "സമയം"])) {
    return {
      reply:
        "Masjid Academy അഡ്മിഷൻ വളരെ ലളിതമാണ്:\n\n1. Courses പേജിൽ നിങ്ങൾക്കിഷ്ടമുള്ള കോഴ്സ് തുറക്കുക.\n2. Class Ratio (1:1 Individual, 1:2, 1:3, അല്ലെങ്കിൽ 1:5 Group) ഉം Class Duration-ഉം Preferred Time-ഉം തിരഞ്ഞെടുക്കുക.\n3. 'Enroll via WhatsApp' അമർത്തുമ്പോൾ നിങ്ങളുടെ വിവരങ്ങൾ ഞങ്ങളുടെ ഒഫീഷ്യൽ WhatsApp നമ്പറിലേക്ക് (" +
        displayPhone +
        ") വരും — അവിടെ 1:1 / ഗ്രൂപ്പ് ഫീസ് വിവരങ്ങളും ട്യൂട്ടർ അസൈൻമെന്റും ഉടൻ ലഭിക്കും.",
      links: [
        { label: "Browse Courses", href: "/courses" },
        { label: "Create Student Account", href: "/register" },
        { label: `WhatsApp · ${displayPhone}`, href: whatsappUrl, external: true },
      ],
    };
  }

  if (containsAny(q, ["live", "jitsi", "attendance", "join class", "missed", "disconnect", "network", "മെന്റർ", "ട്യൂട്ടർ", "ക്ലാസ്", "അറ്റൻഡൻസ്"])) {
    return {
      reply:
        "ലൈവ് ക്ലാസ് & അറ്റൻഡൻസ് സംബന്ധിച്ച സഹായം:\n\n• വിദ്യാർത്ഥികൾ Portal-ൽ ലോഗിൻ ചെയ്ത ശേഷം 'Join Live Class' ബട്ടൺ ക്ലിക്ക് ചെയ്ത് നേരിട്ട് ക്ലാസ്സിൽ കയറാം (വേറെ Jitsi ലോഗിൻ ആവശ്യമില്ല).\n• ട്യൂട്ടറും സ്റ്റുഡന്റും ഒരുമിച്ച് ക്ലാസ്സിൽ കയറുമ്പോഴാണ് അറ്റൻഡൻസ് ടൈമർ തുടങ്ങുക.\n• നെറ്റ്‌വർക്ക് പ്രശ്നം മൂലം പുറത്തുവെച്ച് ക്ലാസ് എടുക്കേണ്ടി വന്നാൽ മെന്റർ വഴി മാനേജറെ അറിയിച്ച് Manual Attendance രേഖപ്പെടുത്താം.",
      links: [
        { label: "Open Student / Staff Portal", href: "/portal" },
        { label: "Student / Portal Login", href: "/login" },
      ],
    };
  }

  if (containsAny(q, ["tutor", "teacher", "mentor", "usthad", "salary", "mukafa", "bank", "apply", "അധ്യാപക", "ട്യൂട്ടർ", "ഉസ്താദ്"])) {
    return {
      reply:
        "Masjid Academy-യിൽ ട്യൂട്ടർ അല്ലെങ്കിൽ മെന്റർ ആയി പ്രവർത്തിക്കാൻ:\n\n• Register പേജിൽ നിന്ന് Tutor / Mentor അപ്ലിക്കേഷൻ സമർപ്പിക്കാം (Manager / Admin അപ്രൂവലിന് ശേഷം ഡാഷ്‌ബോർഡ് തുറക്കും).\n• അപ്രൂവ് ആയ ട്യൂട്ടർമാർക്ക് 'Tutor Login' വഴി ലോഗിൻ ചെയ്ത് അസൈൻ ചെയ്ത കുട്ടികളുടെ ക്ലാസ്സ്, കിതാബുകൾ, Mukafa'ah സ്റ്റാറ്റസ് എന്നിവ കാണാം.",
      links: [
        { label: "Tutor Login", href: "/tutor/login" },
        { label: "Apply / Register", href: "/register" },
        { label: "Meet Our Tutors", href: "/tutors" },
      ],
    };
  }

  if (containsAny(q, ["book", "kithaab", "pdf", "material", "library", "certificate", "verify", "കിതാബ്", "ബുക്ക്", "സർട്ടിഫിക്കറ്റ്"])) {
    return {
      reply:
        "കിതാബ് ലൈബ്രറി & സർട്ടിഫിക്കറ്റ് വിവരങ്ങൾ:\n\n• കോഴ്സിൽ എൻറോൾ ചെയ്ത വിദ്യാർത്ഥികൾക്ക് Portal-നുള്ളിലെ Kithaab Reader വഴി (പേജ് മറിക്കാനും Audio/TTS കേൾക്കാനും കഴിയുന്ന രീതിയിൽ) PDF കിതാബുകൾ ലഭിക്കും.\n• കോഴ്സ് പൂർത്തിയാക്കി 'Completed' ആകുമ്പോൾ QR കോഡോട് കൂടിയ ഒഫീഷ്യൽ സർട്ടിഫിക്കറ്റ് ലഭിക്കും.",
      links: [
        { label: "Open Portal Library", href: "/portal" },
        { label: "Study Materials", href: "/study-materials" },
      ],
    };
  }

  if (containsAny(q, ["contact", "phone", "whatsapp", "email", "help", "support", "ticket", "നമ്പർ", "ഫോൺ", "വാട്സാപ്പ്", "സഹായം"])) {
    return {
      reply: `ഞങ്ങളുടെ അഡ്മിഷൻ & സപ്പോർട്ട് ടീമിനെ നേരിട്ട് ബന്ധപ്പെടാം:\n\n• WhatsApp / Call: ${displayPhone}\n• Email: ${supportEmail}\n• പോർട്ടലിൽ ലോഗിൻ ചെയ്തവർക്ക് Help & Support Tickets വഴിയും സംശയങ്ങൾ അറിയിക്കാം.`,
      links: [
        { label: `WhatsApp · ${displayPhone}`, href: whatsappUrl, external: true },
        { label: "Contact Page", href: "/contact" },
        { label: "Support Tickets", href: "/portal/tickets" },
      ],
    };
  }

  return {
    reply:
      "Assalamu Alaikum! ഞാൻ Usthad. നിങ്ങളുടെ സംശയം കൂടുതൽ വ്യക്തമായി ചോദിക്കാം — ഉദാഹരണത്തിന് കോഴ്സുകൾ, അഡ്മിഷൻ & 1:1–1:5 റേഷ്യോ, ഫീസ്, ലൈവ് ക്ലാസ്, കിതാബ്, അല്ലെങ്കിൽ ട്യൂട്ടർ ലോഗിൻ. ഇസ്ലാമിക/പഠന സംശയങ്ങൾക്ക് ഞങ്ങളുടെ ഉസ്താദുമാരോട് നേരിട്ട് WhatsApp വഴിയും ചോദിക്കാം.",
    links: [
      { label: `Ask Usthad Team on WhatsApp`, href: whatsappUrl, external: true },
      { label: "Browse Courses", href: "/courses" },
      { label: "Join Now", href: "/register" },
    ],
  };
}

export async function POST(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const clientIp = forwarded.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      { error: "Too many messages right now. Please wait a minute and try again." },
      { status: 429 },
    );
  }

  let body: { message?: unknown; history?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const question = String(body.message ?? "").trim().slice(0, 1200);
  if (!question) {
    return NextResponse.json({ error: "Please enter your question." }, { status: 400 });
  }

  const rawHistory = Array.isArray(body.history) ? body.history : [];
  const history: ChatHistoryItem[] = rawHistory
    .slice(-8)
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === "object" && "text" in item),
    )
    .map((item) => ({
      role: item.role === "assistant" ? ("assistant" as const) : ("user" as const),
      text: String(item.text ?? "").trim().slice(0, 1200),
    }))
    .filter((item) => item.text.length > 0);

  const [{ courses }, categories, contact] = await Promise.all([
    getPublishedCourses({ homepageOnly: false }),
    getCategories(),
    getAcademyContactSettings(),
  ]);

  const displayPhone = formatDisplayWhatsappNumber(contact.whatsappNumber);
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "masjidinacademy@gmail.com";
  const whatsappUrl = buildWhatsappChatUrl(
    contact.whatsappNumber,
    `Assalamu Alaikum Masjid Academy, I have a question: ${question}`,
  );
  const categoryNames = categories.map((c) => c.name).filter(Boolean);

  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    "";

  if (geminiKey) {
    const courseCatalogContext = courses
      .slice(0, 25)
      .map(
        (c) =>
          `- ${c.title} (slug: /courses/${c.slug}, level: ${c.level}, language: ${c.language}, summary: ${c.summary || "Online live course"})`,
      )
      .join("\n");

    const systemInstruction = [
      "You are 'Usthad', the respectful, knowledgeable, warm Islamic education & academy assistant for Masjid Academy (motto: Teach · Touch · Transform).",
      "Respond naturally in the same language or script the user uses (Malayalam, Manglish/Malayalam written in English letters, English, or Arabic).",
      "Keep replies clear, concise, helpful, and structured (use short bullet points where useful).",
      "When users ask Islamic educational questions (Qur'an, Tajwid basics, basic Aqeedah, daily Duas, Islamic manners, Arabic grammar), give clear mainstream educational guidance.",
      "For complex personal religious rulings (Fiqh/Fatwa on marriage, divorce, inheritance, financial disputes), respectfully recommend speaking directly with a qualified Masjid Academy scholar via the official WhatsApp helpline.",
      "NEVER invent course names, prices, discounts, schedules, or policies not present below.",
      "",
      "MASJID ACADEMY LIVE DETAILS:",
      `- Official Helpline / WhatsApp: ${displayPhone}`,
      `- Official Email: ${supportEmail}`,
      "- Admissions workflow: Users pick a course -> choose class ratio (1:1, 1:2, 1:3, or 1:5), class duration, and preferred time -> submit straight to Official WhatsApp.",
      "- Important routes: /courses (Course Catalog), /free-classes, /study-materials (Books & Materials), /register (Join / Apply), /login, /tutor/login, /mentor/login, /portal (Student/Staff dashboard), /contact.",
      `- Categories: ${categoryNames.join(", ") || "Qur'an & Tajwid, Arabic Language, Islamic Studies"}`,
      "- Published Courses:",
      courseCatalogContext || "(Courses are currently being updated by academy management.)",
    ].join("\n");

    const contents = [
      ...history.map((item) => ({
        role: item.role === "assistant" ? "model" : "user",
        parts: [{ text: item.text }],
      })),
      { role: "user", parts: [{ text: question }] },
    ];

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14_000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: {
              temperature: 0.4,
              maxOutputTokens: 650,
            },
          }),
        },
      );
      clearTimeout(timeout);

      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const aiText = data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim();

        if (aiText) {
          const suggestedLinks: ChatActionLink[] = [];
          const qLower = question.toLowerCase();
          for (const course of courses) {
            if (qLower.includes(course.title.toLowerCase()) && suggestedLinks.length < 2) {
              suggestedLinks.push({ label: `View ${course.title}`, href: `/courses/${course.slug}` });
            }
          }
          if (containsAny(qLower, ["whatsapp", "contact", "call", "scholar", "fatwa", "fee", "join", "enroll"])) {
            suggestedLinks.push({ label: `WhatsApp · ${displayPhone}`, href: whatsappUrl, external: true });
          }

          return NextResponse.json({
            reply: aiText,
            mode: "ai",
            links: suggestedLinks,
          });
        }
      }
    } catch {
      // Fall through gracefully to grounded Academy Assistant
    }
  }

  const fallback = buildFallbackAssistantReply({
    question,
    courses,
    categoryNames,
    displayPhone,
    whatsappUrl,
    supportEmail,
  });

  return NextResponse.json({
    reply: fallback.reply,
    mode: "assistant",
    links: fallback.links,
  });
}
