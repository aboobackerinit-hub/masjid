import Image from "next/image";
import Link from "next/link";
import { CourseCard } from "@/components/course-card";
import { HomeBannerCarousel } from "@/components/home-banner-carousel";
import { HomeCourseLiveRefresh } from "@/components/home-course-live-refresh";
import { HomeScrollMotion } from "@/components/home-scroll-motion";
import { getActiveBanners, getCategories, getPublishedAnnouncements, getPublishedCourses } from "@/lib/courses";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

const fallbackCategories = [
  { title: "Qur’an & Tajwid", glyph: "۞", query: "Qur'an" },
  { title: "Arabic Language", glyph: "ع", query: "Arabic" },
  { title: "Islamic Studies", glyph: "✳", query: "Islamic" },
  { title: "Faith & Character", glyph: "٭", query: "Faith" },
];

const reasons = [
  { number: "01", title: "A clear path forward", copy: "Structured courses help you understand what comes next and return to earlier lessons when you need." },
  { number: "02", title: "Guidance from teachers", copy: "Learn with tutors who bring care, knowledge, and context to every step of the journey." },
  { number: "03", title: "Learning that fits life", copy: "Study on your schedule, from the device you have, and keep your progress close at hand." },
];

const learningImages = {
  family: "/images/hero-niqab.jpg",
  reader: "https://images.pexels.com/photos/39701502/pexels-photo-39701502/free-photo-of-child-reading-quran-in-a-mosque-environment.jpeg?auto=compress&cs=tinysrgb&w=850",
  group: "https://images.pexels.com/photos/36894640/pexels-photo-36894640/free-photo-of-children-studying-by-lantern-light-indoors.jpeg?auto=compress&cs=tinysrgb&w=900",
};

export const dynamic = "force-dynamic";

function Arrow() {
  return <span aria-hidden="true">↗</span>;
}

export default async function HomePage() {
  const [{ courses, configured }, categories, identity, announcements, banners] = await Promise.all([
    getPublishedCourses({ homepageOnly: true }), getCategories(), getFirebaseIdentity(), getPublishedAnnouncements(2), getActiveBanners(),
  ]);
  let enrolledIds = new Set<string>();
  if (identity?.role === "student" && isFirebaseAdminConfigured()) {
    const { db } = getFirebaseAdmin();
    const enrollments = await db.collection("enrollments").where("studentUid", "==", identity.uid).get();
    enrolledIds = new Set(enrollments.docs.filter((doc) => doc.data().state === "active").map((doc) => String(doc.data().courseId)));
  }
  const featured = courses.slice(0, 6);
  const freeClasses = courses.filter((course) => Number(course.price_inr) === 0).slice(0, 3);
  const availableCategories = categories.length
    ? categories.slice(0, 4).map((category, index) => ({ title: category.name, glyph: ["۞", "ع", "✳", "٭"][index % 4], href: `/courses?category=${category.id}` }))
    : fallbackCategories.map((category) => ({ ...category, href: `/courses?q=${encodeURIComponent(category.query)}` }));

  return (
    <div className="home-redesign">
      <HomeCourseLiveRefresh />
      <HomeScrollMotion />
      <header className="home-nav">
        <div className="home-container home-nav-inner">
          <Link href="/" className="home-brand" aria-label="Masjid Academy home">
            <Image className="home-brand-image" src="/icons/logo.png" alt="Masjid Academy logo" width={54} height={54} priority />
            <span className="home-brand-copy"><strong>MASJID</strong><span className="home-brand-academy">ACADEMY</span><small>Teach · Touch · Transform</small></span>
          </Link>
          <nav className="home-desktop-nav" aria-label="Main navigation">
            <Link href="#home">Home</Link>
            <Link href="/about">About</Link>
            <Link href="#courses">Courses</Link>
            <Link href="/contact">Contact</Link>
          </nav>
          <div className="home-nav-actions">
            <Link href="/login" className="home-profile-link" aria-label="Log in to your account">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.4" /><path d="M5.5 20c.5-3.2 3-5.1 6.5-5.1s6 1.9 6.5 5.1" /></svg>
            </Link>
            <Link href="/register" className="home-button home-button-green">Join Now <Arrow /></Link>
          </div>
          <details className="home-mobile-menu">
            <summary aria-label="Open navigation"><span /><span /><span /></summary>
            <nav aria-label="Mobile navigation">
              <Link href="#home">Home</Link><Link href="/about">About</Link>
              <Link href="#courses">Courses</Link><Link href="/contact">Contact</Link>
              <Link href="/login">Log in</Link><Link href="/register">Join Now</Link>
            </nav>
          </details>
        </div>
      </header>

      <section className="home-hero" id="home">
        <div className="home-pattern" aria-hidden="true" />
        <div className="home-container home-hero-grid">
          <div className="home-hero-copy">
            <span className="home-kicker"><span className="kicker-mark">۞</span> Knowledge for a life of meaning</span>
            <h1>Explore The Path <span>Of Sacred Knowledge</span></h1>
            <p>Explore a world of knowledge through expert tutors, structured courses and meaningful learning experiences.</p>
            <div className="home-hero-actions">
              <Link href="/courses" className="home-button home-button-green">Explore Courses <Arrow /></Link>
              <Link href="/register" className="home-button home-button-white"><span className="play-mark" aria-hidden="true">▶</span> Start Learning</Link>
            </div>
            <div className="home-hero-footnote"><span className="footnote-check">✓</span> Teach · Touch · Transform</div>
          </div>

          <div className="home-collage" aria-label="Families and students learning together">
            <div className="collage-halo" aria-hidden="true" />
            <figure className="collage-photo collage-photo-main">
              <Image src={learningImages.family} alt="A young girl wearing a modest hijab and niqab reading the Qur’an" fill priority unoptimized sizes="(max-width: 700px) 76vw, 32vw" />
              <figcaption>Learning begins together</figcaption>
            </figure>
            <figure className="collage-photo collage-photo-left">
              <Image src={learningImages.reader} alt="A young learner reading the Qur’an in a mosque setting" fill unoptimized sizes="(max-width: 700px) 45vw, 20vw" />
            </figure>
            <figure className="collage-photo collage-photo-bottom">
              <Image src={learningImages.group} alt="Children gathered for a guided religious study session" fill unoptimized sizes="(max-width: 700px) 55vw, 22vw" />
            </figure>
            <div className="collage-seal"><span className="seal-outer">MASJID ACADEMY</span><span className="seal-mark">م</span><small>LEARN WITH PURPOSE</small></div>
            <span className="collage-spark spark-one" aria-hidden="true">✳</span><span className="collage-spark spark-two" aria-hidden="true">✧</span>
          </div>
        </div>
        <div className="hero-bottom-accent" aria-hidden="true"><span /><span /><span /></div>
      </section>

      <HomeBannerCarousel banners={banners} announcements={announcements} />

      <section className="home-section home-categories" id="faculties">
        <div className="home-container">
          <div className="home-section-heading" data-home-reveal>
            <div><span className="home-section-kicker">Find your starting point</span><h2>Explore course <em>faculties</em></h2></div>
            <Link href="/courses" className="home-text-link">View all courses <Arrow /></Link>
          </div>
          <div className="category-grid">
            {availableCategories.map((category, index) => (
              <Link className={`category-card category-tone-${index + 1}`} href={category.href} key={category.title} data-home-reveal>
                <span className="category-glyph" aria-hidden="true">{category.glyph}</span>
                <span className="category-card-title">{category.title}</span>
                <span className="category-arrow" aria-hidden="true">↗</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="home-section home-featured" id="courses">
        <div className="home-container">
          <div className="home-section-heading" data-home-reveal>
            <div><span className="home-section-kicker">Carefully structured learning</span><h2>Featured <em>courses</em></h2></div>
            <Link href="/courses" className="home-text-link">Explore the library <Arrow /></Link>
          </div>
          {featured.length ? <div className="home-course-grid" data-home-reveal>{featured.map((course) => <CourseCard course={course} key={course.id} showJoinAction userId={identity?.role === "student" && identity.approvalStatus === "approved" ? identity.uid : null} enrolled={enrolledIds.has(course.id)} />)}</div> : (
            <div className="home-empty-state" data-home-reveal><span className="empty-state-mark" aria-hidden="true">۞</span><div><h3>{configured ? "Homepage courses are on the way" : "A thoughtful library is taking shape"}</h3><p>{configured ? "Courses marked for the homepage will appear here as the manager publishes them." : "Explore the learning paths while the live course library is being connected."}</p></div><Link href="/courses" className="home-button home-button-outline">Browse courses <Arrow /></Link></div>
          )}
        </div>
      </section>

      <section className="home-free-section">
        <div className="home-container free-panel">
          <div className="free-copy" data-home-reveal><span className="home-section-kicker">An open door to learning</span><h2>Begin with a free <em>class.</em></h2><p>Take your first step with an introductory class and discover a learning rhythm that feels right for you.</p><Link href="/free-classes" className="home-button home-button-white">Explore free classes <Arrow /></Link></div>
          <div className="free-preview-card" data-home-reveal>
            <div className="free-preview-ornament" aria-hidden="true">۞</div>
            <span className="free-label">OPEN LEARNING</span>
            {freeClasses.length ? <div className="free-course-list">{freeClasses.map((course) => <Link href={`/courses/${course.slug}`} key={course.id}><span>{course.title}</span><span aria-hidden="true">→</span></Link>)}</div> : <div className="free-empty-copy"><strong>{configured ? "Free classes are coming soon" : "A welcoming place to begin"}</strong><span>Free courses will be listed here when published.</span></div>}
            <Link href="/study-materials" className="free-material-link">Browse study materials <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </section>

      <section className="home-section tutors-section" id="tutors">
        <div className="home-container tutors-grid">
          <div className="tutor-image-frame" data-home-reveal><Image src={learningImages.reader} alt="A learner focused on a lesson in a calm mosque environment" fill unoptimized sizes="(max-width: 700px) 90vw, 38vw" /><span className="tutor-image-badge"><span>م</span> Guidance with purpose</span></div>
          <div className="tutors-copy" data-home-reveal><span className="home-section-kicker">People who make learning personal</span><h2>Meet the tutors who help knowledge <em>come alive.</em></h2><p>Good teaching makes room for questions, steady progress, and a deeper connection with what you learn.</p><p className="tutors-note">Tutor profiles are published as educators are approved and add their first courses.</p><Link href="/tutors" className="home-button home-button-green">Meet our tutors <Arrow /></Link></div>
        </div>
      </section>

      <section className="home-section why-section" id="why-choose">
        <div className="home-container">
          <div className="why-heading" data-home-reveal><span className="home-section-kicker">A learning experience with care</span><h2>Why choose <em>Masjid Academy?</em></h2><p>Rooted in knowledge. Made for the way people learn today.</p></div>
          <div className="reason-grid">{reasons.map((reason) => <article className="reason-card" key={reason.number} data-home-reveal><span className="reason-number">{reason.number}</span><span className="reason-mark" aria-hidden="true">✳</span><h3>{reason.title}</h3><p>{reason.copy}</p></article>)}</div>
        </div>
      </section>

      <section className="home-section mission-vision-section" id="mission-vision">
        <div className="home-container">
          <div className="why-heading" data-home-reveal>
            <span className="home-section-kicker">Our purpose &amp; direction</span>
            <h2>Guided by <em>purpose.</em> Built for <em>generations.</em></h2>
          </div>
          <div className="mission-vision-grid">
            <article className="mv-card mv-card-mission" data-home-reveal>
              <span className="mv-ornament" aria-hidden="true">۞</span>
              <div className="mv-top">
                <span className="mv-badge">01 · PURPOSE</span>
                <span className="mv-icon" aria-hidden="true">۞</span>
              </div>
              <h3>Our Mission</h3>
              <p>To make authentic Qur’anic, Arabic, and Islamic education accessible to every home through dedicated teachers, caring mentorship, and structured live &amp; guided learning.</p>
              <div className="mv-footer"><span>Teach</span><span>·</span><span>Touch</span><span>·</span><span>Transform</span></div>
            </article>
            <article className="mv-card mv-card-vision" data-home-reveal>
              <span className="mv-ornament" aria-hidden="true">✧</span>
              <div className="mv-top">
                <span className="mv-badge">02 · DIRECTION</span>
                <span className="mv-icon" aria-hidden="true">✧</span>
              </div>
              <h3>Our Vision</h3>
              <p>To nurture confident, God-conscious learners grounded in sacred knowledge and noble character—empowering individuals and families to illuminate their communities.</p>
              <div className="mv-footer"><span>Sacred Knowledge</span><span>·</span><span>Lifelong Growth</span></div>
            </article>
          </div>
        </div>
      </section>

      <section className="home-section stats-section">
        <div className="home-container stats-inner">
          <div className="stats-intro" data-home-reveal><span className="home-section-kicker">Learning, made approachable</span><h2>One meaningful step <em>at a time.</em></h2></div>
          <div className="stats-grid" data-home-reveal><article><strong>{configured ? courses.length : "—"}</strong><span>published courses</span></article><article><strong>{configured ? freeClasses.length : "—"}</strong><span>free classes</span></article><article><strong>At your pace</strong><span>learn when it works for you</span></article></div>
        </div>
      </section>

      <section className="home-section stories-section">
        <div className="home-container stories-grid" data-home-reveal><div className="story-quote-mark" aria-hidden="true">“</div><div><span className="home-section-kicker">Student stories</span><h2>Every learning journey has a story.</h2><p>We’ll share learner experiences here as students choose to tell them. The best stories are real, and always shared with permission.</p></div><Link href="/register" className="home-text-link">Begin your journey <Arrow /></Link></div>
      </section>

      <section className="home-final-cta">
        <div className="home-container final-cta-inner" data-home-reveal><span className="cta-ornament" aria-hidden="true">۞</span><div><span className="home-section-kicker">Your next chapter starts here</span><h2>Make room for <em>learning.</em></h2><p>Join Masjid Academy and grow through knowledge, guidance, and community.</p></div><Link href="/register" className="home-button home-button-green">Join Masjid Academy <Arrow /></Link></div>
      </section>

      <style>{`
        body:has(.home-redesign) .site-header { display: none; }
        .home-redesign { --hm-green: #16834a; --hm-deep: #0b5135; --hm-text: #173b2b; --hm-light: #e8f5ec; --hm-soft: #f5faf6; --hm-line: #dfeae1; color: var(--hm-text); background: #fff; overflow: clip; }
        .home-container { width: min(1200px, calc(100% - 64px)); margin-inline: auto; }
        .home-nav { position: sticky; top: 0; z-index: 30; background: rgba(255,255,255,.96); border-bottom: 1px solid rgba(17,69,43,.08); backdrop-filter: blur(18px); }
        .home-nav-inner { min-height: 82px; display: flex; align-items: center; justify-content: space-between; gap: 26px; }
        .home-brand { display: inline-flex; flex: 0 0 auto; align-items: center; gap: 12px; color: var(--hm-deep); }
        .home-brand-image { width: 54px; height: 54px; flex: 0 0 54px; border-radius: 16px; object-fit: cover; }
        .home-brand-copy { display: flex; flex-direction: column; line-height: 1.2; white-space: nowrap; }
        .home-brand-copy strong { color: var(--hm-deep); font-family: var(--display); font-size: 16px; font-weight: 800; letter-spacing: .09em; line-height: .98; }
        .home-brand-academy { color: var(--hm-deep); font-size: 8px; font-weight: 750; letter-spacing: .42em; line-height: 1; }
        .home-brand-copy small { margin-top: 5px; color: #75877b; font-size: 7px; letter-spacing: .1em; text-transform: uppercase; }
        .home-desktop-nav { display: flex; align-items: center; justify-content: center; gap: clamp(14px, 2vw, 27px); margin-inline: auto; }
        .home-desktop-nav a { color: #40564a; font-size: 11px; font-weight: 700; letter-spacing: .015em; text-transform: uppercase; transition: color .2s ease; white-space: nowrap; }
        .home-desktop-nav a:hover { color: var(--hm-green); }
        .home-nav-actions { display: flex; flex: 0 0 auto; align-items: center; gap: 13px; }
        .home-profile-link { width: 41px; height: 41px; display: grid; place-items: center; border: 1px solid #cfe0d2; border-radius: 50%; color: var(--hm-deep); transition: background .2s, transform .2s; }
        .home-profile-link:hover { background: var(--hm-light); transform: translateY(-2px); }
        .home-profile-link svg { width: 20px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
        .home-button { min-height: 49px; display: inline-flex; align-items: center; justify-content: center; gap: 14px; padding: 0 22px; border: 1px solid transparent; border-radius: 7px; font-size: 12px; font-weight: 750; transition: transform .2s ease, box-shadow .2s ease, background .2s ease; white-space: nowrap; }
        .home-button:hover { transform: translateY(-2px); }
        .home-button-green { color: #fff; background: var(--hm-green); box-shadow: 0 8px 20px rgba(22,131,74,.15); }
        .home-button-green:hover { background: #116d3d; box-shadow: 0 11px 24px rgba(22,131,74,.22); }
        .home-button-green > span, .home-button-white > span:last-child { font-size: 16px; line-height: 1; }
        .home-button-white { color: var(--hm-deep); background: #fff; border-color: #d7e5da; }
        .home-button-white:hover { background: #f9fcf9; }
        .home-button-outline { color: var(--hm-deep); background: transparent; border-color: #cbdccf; }
        .home-mobile-menu { display: none; position: relative; }
        .home-mobile-menu summary { width: 42px; height: 42px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; border: 1px solid #d9e5db; border-radius: 7px; cursor: pointer; list-style: none; }
        .home-mobile-menu summary::-webkit-details-marker { display: none; }
        .home-mobile-menu summary span { width: 17px; border-top: 1.5px solid var(--hm-deep); }
        .home-mobile-menu nav { position: absolute; top: 51px; right: 0; width: min(290px, calc(100vw - 32px)); display: flex; flex-direction: column; padding: 9px; border: 1px solid #dce8de; border-radius: 9px; background: #fff; box-shadow: 0 18px 42px rgba(14,55,32,.14); }
        .home-mobile-menu nav a { padding: 11px 12px; border-radius: 5px; color: #40564a; font-size: 12px; font-weight: 650; text-transform: uppercase; }
        .home-mobile-menu nav a:hover { color: var(--hm-deep); background: var(--hm-soft); }
        .home-hero { position: relative; overflow: hidden; background: linear-gradient(112deg, #f0f8f2 0%, #f5faf6 58%, #eaf5ed 100%); }
        .home-pattern { position: absolute; inset: 0; pointer-events: none; opacity: .37; background-image: radial-gradient(circle at center, rgba(22,131,74,.16) 1px, transparent 1.7px), linear-gradient(45deg, transparent 49.7%, rgba(22,131,74,.045) 50%, transparent 50.3%); background-size: 27px 27px, 84px 84px; mask-image: linear-gradient(90deg, #000, transparent 40%, transparent 80%, #000); animation: home-pattern-drift 36s linear infinite; }
        .home-hero-grid { position: relative; min-height: 635px; display: grid; grid-template-columns: minmax(0,.96fr) minmax(0,1.04fr); align-items: center; gap: 34px; padding-block: 54px 66px; }
        .home-hero-copy { position: relative; z-index: 2; padding-block: 20px; }
        .home-kicker, .home-section-kicker { display: inline-flex; align-items: center; gap: 9px; color: var(--hm-green); font-size: 10px; font-weight: 800; letter-spacing: .15em; line-height: 1.4; text-transform: uppercase; }
        .home-hero-copy > .home-kicker { animation: home-rise-in .7s cubic-bezier(.2,.7,.2,1) .05s both; }
        .kicker-mark { font-size: 17px; }
        .home-hero-copy h1 { max-width: 630px; margin: 19px 0 19px; color: #123b28; font-family: var(--display); font-size: clamp(51px, 5.8vw, 76px); font-weight: 800; letter-spacing: -.065em; line-height: 1.035; animation: home-rise-in .82s cubic-bezier(.2,.7,.2,1) .14s both; }
        .home-hero-copy h1 span { color: var(--hm-green); }
        .home-hero-copy > p { max-width: 505px; margin: 0 0 28px; color: #5b7062; font-size: 15px; line-height: 1.8; animation: home-rise-in .75s cubic-bezier(.2,.7,.2,1) .27s both; }
        .home-hero-actions { display: flex; flex-wrap: wrap; gap: 11px; animation: home-rise-in .72s cubic-bezier(.2,.7,.2,1) .38s both; }
        .play-mark { width: 22px; height: 22px; display: grid; place-items: center; border: 1px solid #c9decf; border-radius: 50%; color: var(--hm-green); font-size: 8px; }
        .home-hero-footnote { display: flex; align-items: center; gap: 9px; margin-top: 24px; color: #718176; font-size: 10px; font-weight: 600; letter-spacing: .03em; animation: home-rise-in .72s cubic-bezier(.2,.7,.2,1) .49s both; }
        .footnote-check { width: 18px; height: 18px; display: grid; place-items: center; border-radius: 50%; color: var(--hm-green); background: #dff1e3; font-size: 10px; }
        .home-collage { position: relative; width: 100%; max-width: 590px; height: 530px; justify-self: end; }
        .collage-halo { position: absolute; top: 35px; right: 23px; width: 400px; height: 400px; border: 1px solid rgba(22,131,74,.15); border-radius: 50%; animation: home-orbit 54s linear infinite; }
        .collage-halo::before, .collage-halo::after { position: absolute; content: ""; inset: 28px; border: 1px dashed rgba(22,131,74,.16); border-radius: 50%; }
        .collage-halo::after { inset: 62px; border-style: solid; }
        .collage-photo { position: absolute; overflow: hidden; margin: 0; border: 7px solid #fff; background: #dcebe0; box-shadow: 0 22px 52px rgba(20,61,36,.17); }
        .collage-photo img { object-fit: cover; }
        .collage-photo::after { position: absolute; inset: 45% 0 0; content: ""; background: linear-gradient(180deg, transparent, rgba(9,46,27,.34)); pointer-events: none; }
        .collage-photo-main { z-index: 1; top: 22px; right: 48px; width: 345px; height: 465px; border-radius: 180px 180px 27px 27px; animation: home-photo-main-in .9s cubic-bezier(.2,.7,.2,1) .22s both, home-drift 8s ease-in-out 1.15s infinite; }
        .collage-photo-main figcaption { position: absolute; z-index: 2; right: 15px; bottom: 14px; left: 15px; color: #fff; font-size: 10px; font-weight: 650; letter-spacing: .04em; text-align: center; }
        .collage-photo-left { z-index: 3; top: 122px; left: 1px; width: 245px; height: 177px; border-radius: 17px; transform: rotate(-5deg); animation: home-photo-left-in .92s cubic-bezier(.2,.7,.2,1) .4s both, home-drift-small 8.5s ease-in-out 1.35s infinite; }
        .collage-photo-bottom { z-index: 2; bottom: 4px; left: 12px; width: 294px; height: 187px; border-radius: 18px; transform: rotate(3deg); animation: home-photo-bottom-in .95s cubic-bezier(.2,.7,.2,1) .56s both, home-drift-bottom 9s ease-in-out 1.55s infinite; }
        .collage-seal { position: absolute; z-index: 4; right: 0; bottom: 60px; width: 127px; height: 127px; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 8px solid #fff; border-radius: 50%; color: #fff; background: var(--hm-deep); box-shadow: 0 14px 35px rgba(11,81,53,.22); transform: rotate(7deg); animation: home-seal-in .72s cubic-bezier(.2,.7,.2,1) .76s both, home-seal-float 6.5s ease-in-out 1.5s infinite; }
        .seal-mark { display: grid; width: 44px; height: 44px; place-items: center; border: 1px solid rgba(255,255,255,.52); border-radius: 50%; font-family: var(--display); font-size: 26px; }
        .seal-outer, .collage-seal small { color: #d8edde; font-size: 6px; font-weight: 700; letter-spacing: .13em; }
        .collage-seal small { margin-top: 5px; font-size: 5px; }
        .collage-spark { position: absolute; z-index: 4; color: #6da47b; animation: home-twinkle 3.2s ease-in-out infinite; }
        .spark-one { top: 32px; left: 54px; font-size: 25px; }
        .spark-two { top: 81px; right: 22px; font-size: 30px; animation-delay: 1s; }
        .hero-bottom-accent { position: absolute; right: 8%; bottom: 0; left: 8%; display: flex; height: 1px; animation: home-accent-in 1.2s ease-out .7s both; transform-origin: center; }
        .hero-bottom-accent span { flex: 1; background: linear-gradient(90deg, transparent, rgba(22,131,74,.18), transparent); }
        .hero-bottom-accent span:nth-child(2) { flex: 2; }
        .home-section { padding-block: 84px; }
        .home-section-heading { display: flex; align-items: end; justify-content: space-between; gap: 22px; margin-bottom: 30px; }
        .home-section-heading h2, .tutors-copy h2, .why-heading h2, .stats-intro h2, .stories-grid h2, .free-copy h2, .final-cta-inner h2 { margin: 9px 0 0; color: #173b2b; font-family: var(--display); font-size: clamp(34px, 4vw, 47px); font-weight: 750; letter-spacing: -.045em; line-height: 1.12; }
        .home-section-heading h2 em, .tutors-copy h2 em, .why-heading h2 em, .stats-intro h2 em, .free-copy h2 em, .final-cta-inner h2 em { color: var(--hm-green); font-weight: 500; }
        .home-text-link { display: inline-flex; align-items: center; gap: 9px; color: var(--hm-green); font-size: 11px; font-weight: 750; white-space: nowrap; }
        .home-text-link span { transition: transform .2s; }
        .home-text-link:hover span { transform: translate(3px,-2px); }
        .home-categories { padding-block: 77px 62px; }
        .category-grid { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 15px; }
        .category-card { position: relative; min-height: 157px; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; padding: 21px; border: 1px solid #e3ece4; border-radius: 11px; background: #fbfdfb; transition: transform .22s ease, border-color .22s ease, box-shadow .22s ease; }
        .category-card::after { position: absolute; content: ""; right: -31px; bottom: -47px; width: 115px; height: 115px; border: 1px solid rgba(22,131,74,.12); border-radius: 50%; }
        .category-card:hover { transform: translateY(-4px); border-color: #bdd8c3; box-shadow: 0 16px 38px rgba(19,74,42,.08); }
        .category-glyph { width: 42px; height: 42px; display: grid; place-items: center; border-radius: 50%; color: var(--hm-green); background: #e8f5ec; font-family: var(--display); font-size: 22px; }
        .category-card-title { max-width: 185px; margin-top: 18px; color: #183d2c; font-family: var(--display); font-size: 17px; font-weight: 700; line-height: 1.25; }
        .category-arrow { position: absolute; right: 18px; bottom: 18px; color: #79a886; font-size: 14px; }
        .category-tone-2 .category-glyph { color: #3f8054; background: #edf6ee; }
        .category-tone-3 .category-glyph { color: #0b6840; background: #e4f2e7; }
        .category-tone-4 .category-glyph { color: #6c966f; background: #f0f6ef; }
        .home-featured { padding-block: 72px 85px; background: var(--hm-soft); }
        .home-featured .home-section-heading { margin-bottom: 27px; }
        .home-course-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 20px; }
        .home-course-grid .course-card { border-color: #e2ebe3; border-radius: 10px; box-shadow: 0 8px 22px rgba(20,61,36,.035); }
        .home-course-grid .course-card:hover { box-shadow: 0 18px 40px rgba(20,61,36,.1); }
        .home-empty-state { min-height: 136px; display: flex; align-items: center; gap: 17px; padding: 24px; border: 1px solid #dfebe1; border-radius: 10px; background: #fff; }
        .empty-state-mark { flex: 0 0 47px; width: 47px; height: 47px; display: grid; place-items: center; border-radius: 50%; color: var(--hm-green); background: var(--hm-light); font-size: 24px; }
        .home-empty-state > div { flex: 1; }
        .home-empty-state h3 { margin: 0 0 4px; color: #173b2b; font-family: var(--display); font-size: 19px; }
        .home-empty-state p { margin: 0; color: #758278; font-size: 11px; }
        .home-free-section { padding-block: 72px; }
        .free-panel { position: relative; display: grid; grid-template-columns: 1.05fr .95fr; align-items: center; gap: 60px; overflow: hidden; min-height: 328px; padding: 47px 55px; border-radius: 14px; color: #fff; background: var(--hm-deep); }
        .free-panel::before, .free-panel::after { position: absolute; content: ""; border: 1px solid rgba(224,245,228,.12); border-radius: 50%; pointer-events: none; }
        .free-panel::before { width: 480px; height: 480px; top: -302px; right: -36px; }
        .free-panel::after { width: 380px; height: 380px; top: -252px; right: 14px; }
        .free-copy, .free-preview-card { position: relative; z-index: 1; }
        .free-copy .home-section-kicker { color: #b9dfc1; }
        .free-copy h2 { color: #fff; font-size: 43px; }
        .free-copy h2 em { color: #a7d8b2; }
        .free-copy p { max-width: 445px; margin: 14px 0 22px; color: #d2e5d6; font-size: 12px; line-height: 1.8; }
        .free-preview-card { min-height: 220px; padding: 24px 25px 18px; border: 1px solid rgba(226,244,229,.24); border-radius: 11px; background: rgba(255,255,255,.08); backdrop-filter: blur(9px); }
        .free-preview-ornament { position: absolute; top: 15px; right: 17px; color: rgba(219,241,222,.23); font-size: 34px; }
        .free-label { display: block; color: #c3e2ca; font-size: 8px; font-weight: 800; letter-spacing: .18em; }
        .free-empty-copy { display: flex; flex-direction: column; gap: 6px; margin-top: 31px; }
        .free-empty-copy strong { color: #fff; font-family: var(--display); font-size: 20px; }
        .free-empty-copy span { color: #c6dfcb; font-size: 10px; }
        .free-course-list { display: flex; flex-direction: column; margin-top: 15px; }
        .free-course-list a { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid rgba(231,245,233,.17); color: #fff; font-size: 11px; }
        .free-course-list a:hover { color: #bce4c5; }
        .free-material-link { display: inline-flex; gap: 7px; margin-top: 15px; color: #c1e0c8; font-size: 9px; font-weight: 700; }
        .tutors-section { padding-block: 74px 88px; }
        .tutors-grid { display: grid; grid-template-columns: .9fr 1.1fr; align-items: center; gap: 78px; }
        .tutor-image-frame { position: relative; min-height: 410px; overflow: hidden; border: 8px solid #fff; border-radius: 160px 160px 14px 14px; background: #e6f1e8; box-shadow: 0 18px 50px rgba(24,66,40,.13); }
        .tutor-image-frame img { object-fit: cover; object-position: 50% 42%; }
        .tutor-image-badge { position: absolute; right: 13px; bottom: 14px; display: inline-flex; align-items: center; gap: 9px; padding: 9px 13px; border-radius: 40px; color: var(--hm-deep); background: rgba(255,255,255,.94); box-shadow: 0 7px 18px rgba(0,0,0,.12); font-size: 9px; font-weight: 750; }
        .tutor-image-badge span { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50%; color: #fff; background: var(--hm-deep); font-family: var(--display); font-size: 15px; }
        .tutors-copy h2 { margin-block: 13px 15px; font-size: clamp(36px,4.2vw,49px); }
        .tutors-copy > p { max-width: 520px; color: #65776b; font-size: 13px; line-height: 1.8; }
        .tutors-copy .tutors-note { margin: 16px 0 22px; padding-left: 13px; border-left: 2px solid #b8d8bf; color: #829086; font-size: 10px; }
        .why-section { padding-block: 81px 90px; background: #f7faf7; }
        .why-heading { max-width: 650px; margin: 0 auto 33px; text-align: center; }
        .why-heading h2 { margin-block: 10px 8px; }
        .why-heading > p { margin: 0; color: #77857b; font-size: 12px; }
        .reason-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 17px; }
        .reason-card { position: relative; min-height: 227px; padding: 24px 23px; border: 1px solid #e2ebe3; border-radius: 10px; background: #fff; transition: transform .22s, box-shadow .22s; }
        .reason-card:hover { transform: translateY(-4px); box-shadow: 0 15px 35px rgba(21,75,43,.08); }
        .reason-number { color: #88ad91; font-family: var(--display); font-size: 12px; }
        .reason-mark { position: absolute; top: 19px; right: 22px; color: #b8d9bf; font-size: 19px; }
        .reason-card h3 { margin: 38px 0 7px; color: #173b2b; font-family: var(--display); font-size: 19px; }
        .reason-card p { margin: 0; color: #77857b; font-size: 11px; line-height: 1.75; }
        .mission-vision-section { padding-block: 78px; background: #fff; }
        .mission-vision-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; }
        .mv-card { position: relative; overflow: hidden; display: flex; flex-direction: column; min-height: 270px; padding: 34px 32px; border-radius: 16px; transition: transform .22s ease, box-shadow .22s ease; }
        .mv-card:hover { transform: translateY(-4px); }
        .mv-card-mission { border: 1px solid #d9e9dd; background: linear-gradient(145deg, #ffffff, #f3faf5); color: #173b2b; box-shadow: 0 14px 36px rgb(20 64 38 / 6%); }
        .mv-card-vision { border: 1px solid #0b5135; background: linear-gradient(140deg, #0b5135 0%, #126944 100%); color: #ffffff; box-shadow: 0 18px 42px rgb(11 81 53 / 18%); }
        .mv-ornament { position: absolute; right: -16px; bottom: -46px; font-size: 165px; line-height: 1; pointer-events: none; }
        .mv-card-mission .mv-ornament { color: rgb(22 131 74 / 6%); }
        .mv-card-vision .mv-ornament { color: rgb(255 255 255 / 7%); }
        .mv-top { position: relative; z-index: 1; display: flex; align-items: center; justify-content: space-between; margin-bottom: 22px; }
        .mv-badge { font-size: 9px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; padding: 5px 11px; border-radius: 99px; }
        .mv-card-mission .mv-badge { color: var(--hm-green); background: #e8f5ec; }
        .mv-card-vision .mv-badge { color: #d9f1df; background: rgb(255 255 255 / 14%); }
        .mv-icon { width: 42px; height: 42px; display: grid; place-items: center; border-radius: 50%; font-size: 19px; }
        .mv-card-mission .mv-icon { color: var(--hm-green); background: #e8f5ec; }
        .mv-card-vision .mv-icon { color: #ffffff; background: rgb(255 255 255 / 14%); }
        .mv-card h3 { position: relative; z-index: 1; margin: 0 0 10px; font-family: var(--display); font-size: clamp(24px, 2.5vw, 30px); font-weight: 750; letter-spacing: -.035em; }
        .mv-card-mission h3 { color: #123b28; }
        .mv-card-vision h3 { color: #ffffff; }
        .mv-card p { position: relative; z-index: 1; margin: 0 0 24px; font-size: 13px; line-height: 1.8; }
        .mv-card-mission p { color: #546a5c; }
        .mv-card-vision p { color: #dcf0e1; }
        .mv-footer { position: relative; z-index: 1; margin-top: auto; display: flex; gap: 10px; align-items: center; font-size: 10px; font-weight: 750; letter-spacing: .12em; text-transform: uppercase; }
        .mv-card-mission .mv-footer { color: var(--hm-green); }
        .mv-card-vision .mv-footer { color: #a7deb6; }
        .stats-section { padding-block: 65px; background: #e8f5ec; }
        .stats-inner { display: grid; grid-template-columns: .9fr 1.1fr; align-items: center; gap: 45px; }
        .stats-intro h2 { max-width: 430px; font-size: 38px; }
        .stats-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 13px; }
        .stats-grid article { min-height: 105px; display: flex; flex-direction: column; justify-content: center; gap: 4px; padding: 15px; border-left: 1px solid #bcd9c2; }
        .stats-grid strong { color: var(--hm-deep); font-family: var(--display); font-size: 27px; font-weight: 700; letter-spacing: -.04em; }
        .stats-grid span { color: #617768; font-size: 9px; }
        .stories-section { padding-block: 72px; }
        .stories-grid { display: grid; grid-template-columns: 72px 1fr auto; align-items: center; gap: 20px; padding: 28px 34px; border: 1px solid #e3ece4; border-radius: 11px; background: #fff; }
        .story-quote-mark { align-self: start; color: #acd2b4; font-family: var(--display); font-size: 82px; line-height: .9; }
        .stories-grid h2 { margin-block: 8px 6px; font-size: 28px; }
        .stories-grid p { max-width: 650px; margin: 0; color: #728076; font-size: 11px; line-height: 1.75; }
        .home-final-cta { padding-block: 29px 68px; }
        .final-cta-inner { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 28px; overflow: hidden; padding: 34px 40px; border-radius: 12px; background: #f6faf6; }
        .final-cta-inner h2 { margin-block: 7px 5px; font-size: 34px; }
        .final-cta-inner p { margin: 0; color: #748178; font-size: 11px; }
        .cta-ornament { position: absolute; right: 260px; color: rgba(22,131,74,.07); font-size: 145px; pointer-events: none; }
        .final-cta-inner .home-button { position: relative; z-index: 1; }
        .home-redesign a:focus-visible, .home-redesign summary:focus-visible { outline: 3px solid #69b982; outline-offset: 4px; }
        .home-redesign[data-home-motion-ready="true"] [data-home-reveal] { opacity: 0; translate: 0 22px; transition: opacity .75s cubic-bezier(.2,.7,.2,1) var(--home-reveal-delay, 0ms), translate .75s cubic-bezier(.2,.7,.2,1) var(--home-reveal-delay, 0ms); }
        .home-redesign[data-home-motion-ready="true"] [data-home-reveal].home-visible { opacity: 1; translate: 0 0; }
        @keyframes home-rise-in { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes home-photo-main-in { from { opacity: 0; transform: translateY(24px) scale(.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes home-photo-left-in { from { opacity: 0; transform: rotate(-5deg) translateY(21px) scale(.96); } to { opacity: 1; transform: rotate(-5deg) translateY(0) scale(1); } }
        @keyframes home-photo-bottom-in { from { opacity: 0; transform: rotate(3deg) translateY(24px) scale(.96); } to { opacity: 1; transform: rotate(3deg) translateY(0) scale(1); } }
        @keyframes home-seal-in { from { opacity: 0; transform: rotate(-8deg) scale(.78); } to { opacity: 1; transform: rotate(7deg) scale(1); } }
        @keyframes home-seal-float { 0%,100% { transform: rotate(7deg) translateY(0); } 50% { transform: rotate(4deg) translateY(-8px); } }
        @keyframes home-orbit { to { transform: rotate(360deg); } }
        @keyframes home-pattern-drift { to { background-position: 27px 27px, 84px 84px; } }
        @keyframes home-accent-in { from { opacity: 0; transform: scaleX(.35); } to { opacity: 1; transform: scaleX(1); } }
        @keyframes home-drift { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-9px); } }
        @keyframes home-drift-small { 0%,100% { transform: rotate(-5deg) translateY(0); } 50% { transform: rotate(-5deg) translateY(-6px); } }
        @keyframes home-drift-bottom { 0%,100% { transform: rotate(3deg) translateY(0); } 50% { transform: rotate(3deg) translateY(-5px); } }
        @keyframes home-twinkle { 0%,100% { opacity: .55; transform: scale(.95); } 50% { opacity: 1; transform: scale(1.08); } }
        @media (max-width: 1080px) {
          .home-nav-inner { gap: 15px; }
          .home-desktop-nav { gap: 13px; }
          .home-desktop-nav a { font-size: 9px; }
          .home-brand-image { width: 47px; height: 47px; flex-basis: 47px; }
          .home-brand-copy strong { font-size: 13px; }
          .home-brand-academy { font-size: 7px; }
          .home-brand-copy small { font-size: 6px; }
          .home-nav-actions { gap: 8px; }
          .home-nav-actions .home-button { min-height: 43px; padding-inline: 15px; font-size: 10px; }
          .home-profile-link { width: 37px; height: 37px; }
          .home-hero-grid { min-height: 590px; gap: 10px; }
          .home-collage { transform: scale(.9); transform-origin: center right; }
          .tutors-grid { gap: 48px; }
        }
        @media (max-width: 820px) {
          .home-container { width: min(100% - 44px, 700px); }
          .home-nav-inner { min-height: 72px; }
          .home-brand-image { width: 42px; height: 42px; flex-basis: 42px; }
          .home-brand-copy strong { font-size: 12px; }
          .home-desktop-nav, .home-nav-actions { display: none; }
          .home-mobile-menu { display: block; }
          .home-hero-grid { min-height: auto; grid-template-columns: 1fr 1fr; padding-block: 50px 54px; }
          .home-hero-copy h1 { font-size: clamp(45px, 6.8vw, 61px); }
          .home-hero-copy > p { font-size: 13px; }
          .home-collage { height: 445px; transform: scale(.83); }
          .collage-photo-main { right: 23px; width: 295px; height: 400px; }
          .collage-photo-left { width: 205px; height: 150px; }
          .collage-photo-bottom { width: 250px; height: 157px; }
          .collage-seal { right: -2px; bottom: 47px; width: 110px; height: 110px; }
          .collage-halo { right: 0; width: 345px; height: 345px; }
          .category-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
          .home-course-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
          .free-panel { gap: 30px; padding: 36px; }
          .free-copy h2 { font-size: 36px; }
          .tutors-grid { gap: 35px; }
          .tutor-image-frame { min-height: 350px; }
          .reason-grid { gap: 11px; }
          .reason-card { min-height: 245px; padding: 19px; }
          .mission-vision-grid { grid-template-columns: 1fr; gap: 14px; }
          .mv-card { min-height: 0; padding: 26px 22px; }
          .stats-inner { grid-template-columns: 1fr; gap: 22px; }
          .stats-intro h2 { max-width: none; }
          .stories-grid { grid-template-columns: 48px 1fr; gap: 14px; }
          .stories-grid .home-text-link { grid-column: 2; }
        }
        @media (max-width: 600px) {
          .home-container { width: calc(100% - 36px); }
          .home-nav-inner { min-height: 68px; }
          .home-brand-image { width: 39px; height: 39px; flex-basis: 39px; border-radius: 12px; }
          .home-brand-copy strong { font-size: 11px; }
          .home-brand-copy small { font-size: 5px; }
          .home-hero-grid { grid-template-columns: 1fr; gap: 8px; padding-block: 42px 18px; }
          .home-hero-copy { padding: 0; }
          .home-hero-copy h1 { max-width: 520px; margin-block: 15px 13px; font-size: clamp(43px, 11.8vw, 62px); line-height: 1.01; }
          .home-hero-copy > p { max-width: 455px; margin-bottom: 19px; font-size: 12px; line-height: 1.75; }
          .home-kicker { font-size: 8px; }
          .home-button { min-height: 46px; padding-inline: 16px; font-size: 10px; }
          .home-hero-actions { gap: 8px; }
          .home-hero-footnote { margin-top: 16px; font-size: 9px; }
          .home-collage { width: min(100%, 430px); height: 390px; margin: 0 auto; transform: none; }
          .collage-halo { top: 23px; right: 11px; width: 300px; height: 300px; }
          .collage-halo::before { inset: 20px; }
          .collage-halo::after { inset: 43px; }
          .collage-photo { border-width: 5px; }
          .collage-photo-main { top: 7px; right: 24px; width: 245px; height: 340px; border-radius: 130px 130px 21px 21px; }
          .collage-photo-left { top: 77px; left: -1px; width: 164px; height: 122px; border-radius: 13px; }
          .collage-photo-bottom { bottom: 1px; left: 0; width: 205px; height: 128px; border-radius: 14px; }
          .collage-seal { right: 1px; bottom: 41px; width: 88px; height: 88px; border-width: 6px; }
          .seal-mark { width: 32px; height: 32px; font-size: 20px; }
          .seal-outer { font-size: 4.7px; }
          .collage-seal small { font-size: 4px; }
          .spark-one { top: 19px; left: 27px; font-size: 18px; }
          .spark-two { top: 45px; right: 4px; font-size: 22px; }
          .home-section { padding-block: 58px; }
          .home-section-heading { align-items: flex-start; flex-direction: column; gap: 12px; margin-bottom: 21px; }
          .home-section-heading h2, .tutors-copy h2, .why-heading h2 { font-size: 34px; }
          .home-section-kicker { font-size: 8px; }
          .home-categories { padding-block: 54px 43px; }
          .category-grid { gap: 9px; }
          .category-card { min-height: 130px; padding: 14px; }
          .category-glyph { width: 35px; height: 35px; font-size: 19px; }
          .category-card-title { margin-top: 12px; font-size: 14px; }
          .category-arrow { right: 12px; bottom: 12px; }
          .home-featured { padding-block: 54px; }
          .home-course-grid { grid-template-columns: 1fr; gap: 12px; }
          .home-empty-state { align-items: flex-start; flex-wrap: wrap; gap: 11px; padding: 18px; }
          .home-empty-state > div { min-width: calc(100% - 62px); }
          .home-empty-state .home-button { margin-left: 58px; }
          .home-free-section { padding-block: 49px; }
          .free-panel { grid-template-columns: 1fr; gap: 23px; padding: 27px 22px; border-radius: 11px; }
          .free-copy h2 { font-size: 33px; }
          .free-copy p { margin-block: 10px 17px; font-size: 11px; }
          .free-preview-card { min-height: 185px; padding: 18px; }
          .free-empty-copy { margin-top: 22px; }
          .free-empty-copy strong { font-size: 17px; }
          .tutors-section { padding-block: 52px 62px; }
          .tutors-grid { grid-template-columns: 1fr; gap: 25px; }
          .tutor-image-frame { min-height: 310px; width: min(100%, 390px); justify-self: center; border-radius: 140px 140px 13px 13px; }
          .tutors-copy h2 { margin-block: 10px; }
          .tutors-copy > p { font-size: 11px; }
          .why-section { padding-block: 58px; }
          .why-heading { margin-bottom: 23px; text-align: left; }
          .reason-grid { grid-template-columns: 1fr; gap: 9px; }
          .reason-card { min-height: 0; padding: 17px; }
          .reason-card h3 { margin: 15px 0 5px; font-size: 17px; }
          .reason-card p { font-size: 10px; }
          .reason-mark { top: 13px; }
          .stats-section { padding-block: 42px; }
          .stats-inner { gap: 15px; }
          .stats-intro h2 { font-size: 31px; }
          .stats-grid { gap: 5px; }
          .stats-grid article { min-height: 90px; padding: 10px; }
          .stats-grid strong { font-size: 21px; }
          .stats-grid span { font-size: 8px; }
          .stories-section { padding-block: 48px; }
          .stories-grid { grid-template-columns: 34px 1fr; gap: 9px; padding: 20px 16px; }
          .story-quote-mark { font-size: 54px; }
          .stories-grid h2 { font-size: 22px; }
          .stories-grid p { font-size: 10px; }
          .stories-grid .home-text-link { grid-column: 2; }
          .home-final-cta { padding-block: 12px 50px; }
          .final-cta-inner { align-items: flex-start; flex-direction: column; gap: 17px; padding: 24px 19px; }
          .final-cta-inner h2 { font-size: 29px; }
          .final-cta-inner p { max-width: 280px; font-size: 10px; }
          .cta-ornament { right: -7px; bottom: -34px; font-size: 95px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .home-redesign *, .home-redesign *::before, .home-redesign *::after { animation: none !important; scroll-behavior: auto !important; transition-duration: .01ms !important; }
        }
      `}</style>
    </div>
  );
}
