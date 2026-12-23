import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPrice, getPublishedCourses, getVideoEmbedUrl, mapFirebaseCourse } from "@/lib/courses";
import { enrollFreeCourse } from "@/app/courses/actions";
import { PaidCourseCheckout } from "@/components/paid-course-checkout";
import { isRazorpayConfigured } from "@/lib/payments";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  if (!isFirebaseAdminConfigured()) return { title: "Course details" };
  const { slug } = await params;
  const { courses } = await getPublishedCourses();
  const course = courses.find((item) => item.slug === slug);
  return course ? { title: course.title, description: course.summary } : { title: "Course not found" };
}

export default async function CourseDetailsPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!isFirebaseAdminConfigured()) {
    return <section className="section"><div className="shell status-panel"><span className="eyebrow">Course catalog</span><h1>Connect the learning library</h1><p>Add the Firebase project settings and server service account to browse course details.</p><Link className="button button-primary" href="/courses">Back to courses</Link></div></section>;
  }

  const { slug } = await params;
  const { db } = getFirebaseAdmin();
  const [{ docs }, identity] = await Promise.all([
    db.collection("courses").where("slug", "==", slug).limit(1).get(), getFirebaseIdentity(),
  ]);
  const courseDoc = docs[0];
  if (!courseDoc) notFound();
  const course = mapFirebaseCourse(courseDoc.id, courseDoc.data());
  const enrollment = identity ? await db.collection("enrollments").doc(identity.uid + "_" + course.id).get() : null;
  const studentProfile = identity && identity.role === "student" ? await db.collection("profiles").doc(identity.uid).get() : null;
  const assignedTutorUid = String(studentProfile?.data()?.tutorUid ?? "");
  const isEnrolled = enrollment?.data()?.state === "active";
  const isOwner = identity?.uid === course.tutor_id;
  const isStaff = Boolean(identity && ["super_admin", "manager", "mentor"].includes(identity.role) && identity.approvalStatus === "approved");
  if (course.state !== "published" && !isEnrolled && !isOwner && !isStaff) notFound();
  const [moduleSnapshots, liveSnapshot] = await Promise.all([
    db.collection("courses").doc(course.id).collection("modules").get(),
    db.collection("liveClasses").where("courseId", "==", course.id).where("status", "==", "live").limit(25).get(),
  ]);
  const hasCourseAccess = (course.state === "published" && Number(course.price_inr) === 0) || isEnrolled || isOwner || isStaff;
  const activeLiveClasses = hasCourseAccess
    ? liveSnapshot.docs
        .filter((doc) => {
          const d = doc.data();
          if (identity?.role === "student") {
            if (d.studentUid && String(d.studentUid) !== identity.uid) return false;
            const effectiveTutorUid = assignedTutorUid || (course.tutor_id ? String(course.tutor_id) : "");
            if (effectiveTutorUid && d.tutorUid && String(d.tutorUid) !== effectiveTutorUid) return false;
          } else if (identity?.role === "tutor" && d.tutorUid && String(d.tutorUid) !== identity.uid) {
            return false;
          }
          return true;
        })
        .map((doc) => ({ id: doc.id, title: String(doc.data().title ?? "Live Class"), meetingUrl: String(doc.data().meetingUrl ?? "") }))
    : [];
  const introEmbed = hasCourseAccess ? getVideoEmbedUrl(course.intro_video_url) : null;
  const modules = await Promise.all(moduleSnapshots.docs.map(async (moduleDoc) => {
    const data = moduleDoc.data();
    const lessons = await moduleDoc.ref.collection("lessons").get();
    return {
      id: moduleDoc.id,
      title: String(data.title ?? ""),
      description: String(data.description ?? ""),
      sort_order: Number(data.sortOrder ?? 0),
      lessons: lessons.docs.map((lesson) => ({
        id: lesson.id,
        title: String(lesson.data().title ?? ""),
        summary: String(lesson.data().summary ?? ""),
        video_url: lesson.data().videoUrl ? String(lesson.data().videoUrl) : null,
        pdf_url: lesson.data().pdfUrl ? String(lesson.data().pdfUrl) : null,
        duration_seconds: Number(lesson.data().durationSeconds ?? 0),
        is_preview: Boolean(lesson.data().isPreview),
        sort_order: Number(lesson.data().sortOrder ?? 0),
      })).filter((lesson) => hasCourseAccess || lesson.is_preview),
    };
  }));
  modules.sort((a, b) => a.sort_order - b.sort_order);
  const duration = course.access_duration_days ? `${course.access_duration_days} days access` : "Lifetime access";

  return (
    <section className="course-detail-page section">
      <div className="shell">
        <Link className="back-link" href="/courses">← All courses</Link>
        <div className="course-detail-grid">
          <div className="course-detail-main">
            <div className="detail-art">
              {course.thumbnail_url ? (
                <img className="course-art-image" src={course.thumbnail_url} alt={course.title} />
              ) : (
                <>
                  <span className="course-art-orbit" />
                  <span className="detail-art-letter">{course.title.charAt(0).toUpperCase()}</span>
                  <span className="detail-art-tag">MASJID ACADEMY · GUIDED LEARNING</span>
                </>
              )}
            </div>
            <div className="course-detail-copy"><div className="course-meta"><span>{course.category?.name || course.level}</span><span className="meta-dot" /><span>{course.language}</span></div><h1>{course.title}</h1>{course.subtitle && <p className="course-detail-subtitle">{course.subtitle}</p>}<p className="detail-summary">{course.summary}</p>{course.instructor_name && <p className="course-detail-tutor">Tutor · <strong>{course.instructor_name}</strong></p>}<div className="detail-description">{course.description ? <p>{course.description}</p> : <p>Learn step by step with a clear curriculum, thoughtful guidance, and lessons you can return to at your own pace.</p>}{course.schedule_access && <p><strong>Schedule &amp; access:</strong> {course.schedule_access}</p>}</div>
              {activeLiveClasses.length > 0 && <div className="course-live-alert">{activeLiveClasses.map((live) => <div className="live-class-card" key={live.id}><div><span className="state-pill state-live">LIVE CLASS NOW</span><h3>{live.title}</h3></div><a className="button button-primary" href={`/api/classroom/redirect?id=${live.id}`} target="_blank" rel="noopener noreferrer">Join live class <span aria-hidden="true">↗</span></a></div>)}</div>}
              {hasCourseAccess && (introEmbed || course.syllabus_pdf_url) && <div className="course-media-box">
                {introEmbed?.type === "iframe" && <div className="video-frame"><iframe src={introEmbed.src} title={course.title + " intro video"} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div>}
                {introEmbed?.type === "video" && <video className="video-player" controls src={introEmbed.src} />}
                <div className="media-links-row">
                  {introEmbed?.type === "link" && <a className="button button-outline" href={introEmbed.src} target="_blank" rel="noreferrer">Watch course intro video ↗</a>}
                  {course.syllabus_pdf_url && <a className="button button-outline" href={course.syllabus_pdf_url} target="_blank" rel="noreferrer">Open syllabus PDF ↗</a>}
                </div>
              </div>}
            </div>
            <div className="curriculum-block"><div className="curriculum-heading"><div><span className="eyebrow">Course outline</span><h2>What you’ll learn</h2></div><span>{modules?.length ?? 0} {modules?.length === 1 ? "module" : "modules"}</span></div>
              {modules?.length ? <div className="curriculum-list">{modules.map((module) => <article className="module-row" key={module.id}><div className="module-symbol">＋</div><div><h3>{module.title}</h3><p>{module.description || "A focused part of your learning path."}</p>{Array.isArray(module.lessons) && module.lessons.length > 0 ? <ul className="lesson-media-list">{module.lessons.sort((a, b) => a.sort_order - b.sort_order).map((lesson) => {
                const videoEmbed = getVideoEmbedUrl(lesson.video_url);
                return <li key={lesson.id}>
                  <div className="lesson-row-head"><strong>{lesson.title}</strong>{lesson.is_preview && <span className="preview-pill">Preview</span>}</div>
                  {lesson.summary && <p className="lesson-row-summary">{lesson.summary}</p>}
                  {videoEmbed?.type === "iframe" && <div className="video-frame video-frame-sm"><iframe src={videoEmbed.src} title={lesson.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div>}
                  {videoEmbed?.type === "video" && <video className="video-player" controls src={videoEmbed.src} />}
                  {(videoEmbed?.type === "link" || lesson.pdf_url) && <div className="media-links-row">
                    {videoEmbed?.type === "link" && <a className="media-chip" href={videoEmbed.src} target="_blank" rel="noreferrer">Watch video ↗</a>}
                    {lesson.pdf_url && <a className="media-chip" href={lesson.pdf_url} target="_blank" rel="noreferrer">Open lesson PDF ↗</a>}
                  </div>}
                </li>;
              })}</ul> : null}</div></article>)}</div> : <div className="inline-empty"><p>The teaching team is preparing the course outline.</p></div>}
            </div>
          </div>
          <aside className="enroll-card">{course.coupon_badge && <span className="course-coupon-badge">{course.coupon_badge}</span>}<div className="enroll-price">{formatPrice(Number(course.price_inr))}</div><p className="enroll-access">{course.schedule_access || duration}</p>
            {course.pricing_tiers && course.pricing_tiers.length > 0 && (
              <div className="course-pricing-table">
                <h3>Course Pricing</h3>
                <div className="course-pricing-rows">
                  {course.pricing_tiers.map((tier, idx) => (
                    <div className="course-pricing-row" key={idx}>
                      <span className="pricing-tier-label">{tier.label}</span>
                      <div className="pricing-tier-amounts">
                        {tier.priceAed && <strong>{tier.priceAed} AED*</strong>}
                        {tier.priceUsd && <strong>{tier.priceUsd} USD*</strong>}
                        {tier.priceInr && <strong>₹{tier.priceInr}</strong>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="enroll-divider" />
            <ul className="enroll-benefits"><li><span>✓</span> Learn at your own pace</li><li><span>✓</span> Revisit lessons as you grow</li><li><span>✓</span> Progress saved to your account</li></ul>
            {isEnrolled ? <div className="enrolled-state"><p>You’re enrolled in this course.</p><Link className="button button-primary button-full" href="/portal">Go to your learning <span aria-hidden="true">→</span></Link></div> : course.state !== "published" ? <div className="checkout-note"><strong>This course is not open for new enrollment.</strong><p>Current students can continue using their existing access.</p></div> : Number(course.price_inr) === 0 ? identity?.role === "student" && identity.approvalStatus === "approved" ? <form action={enrollFreeCourse}><input type="hidden" name="courseId" value={course.id} /><button className="button button-primary button-full" type="submit">Enroll for free <span aria-hidden="true">→</span></button></form> : <Link className="button button-primary button-full" href={`/login?next=/courses/${course.slug}`}>Log in to enroll <span aria-hidden="true">→</span></Link> : identity?.role === "student" && identity.approvalStatus === "approved" && isRazorpayConfigured() ? <PaidCourseCheckout courseId={course.id} /> : <div className="checkout-note"><strong>{identity ? "Secure checkout is not configured yet." : "Log in to purchase this course."}</strong><p>{identity ? "Connect the Razorpay merchant keys and payment webhook to open paid enrollment." : "Your account will keep your course access and progress together."}</p>{!identity && <Link className="text-link" href={`/login?next=/courses/${course.slug}`}>Log in to continue <span aria-hidden="true">→</span></Link>}</div>}
            <p className="secure-note"><span aria-hidden="true">◈</span> Your progress stays with your account</p>
          </aside>
        </div>
      </div>
    </section>
  );
}
