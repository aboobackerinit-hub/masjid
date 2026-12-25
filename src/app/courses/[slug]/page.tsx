import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getOfficialWhatsappNumber, getPublishedCourses, mapFirebaseCourse } from "@/lib/courses";
import { CourseWhatsappEnroll } from "@/components/course-whatsapp-enroll";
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
  const isEnrolled = enrollment?.data()?.state === "active";
  const isStaff = Boolean(identity && ["super_admin", "manager", "mentor"].includes(identity.role) && identity.approvalStatus === "approved");
  if (course.state !== "published" && !isEnrolled && !isStaff) notFound();

  const [moduleSnapshots, officialWhatsapp] = await Promise.all([
    db.collection("courses").doc(course.id).collection("modules").get(),
    getOfficialWhatsappNumber(),
  ]);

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
        is_preview: Boolean(lesson.data().isPreview),
        sort_order: Number(lesson.data().sortOrder ?? 0),
      })),
    };
  }));
  modules.sort((a, b) => a.sort_order - b.sort_order);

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
            <div className="course-detail-copy">
              <div className="course-meta"><span>{course.category?.name || course.level}</span><span className="meta-dot" /><span>{course.language}</span></div>
              <h1>{course.title}</h1>
              {course.subtitle && <p className="course-detail-subtitle">{course.subtitle}</p>}
              <p className="detail-summary">{course.summary}</p>
              <div className="detail-description">
                {course.description ? <p>{course.description}</p> : <p>Learn step by step with a clear curriculum, thoughtful guidance, and lessons you can return to at your own pace.</p>}
                {course.schedule_access && <p><strong>Schedule &amp; access:</strong> {course.schedule_access}</p>}
              </div>
            </div>
            <div className="curriculum-block">
              <div className="curriculum-heading"><div><span className="eyebrow">Course outline</span><h2>What you’ll learn</h2></div><span>{modules?.length ?? 0} {modules?.length === 1 ? "module" : "modules"}</span></div>
              {modules?.length ? <div className="curriculum-list">{modules.map((module) => <article className="module-row" key={module.id}><div className="module-symbol">＋</div><div><h3>{module.title}</h3><p>{module.description || "A focused part of your learning path."}</p>{Array.isArray(module.lessons) && module.lessons.length > 0 ? <ul className="lesson-media-list">{module.lessons.sort((a, b) => a.sort_order - b.sort_order).map((lesson) => <li key={lesson.id}><div className="lesson-row-head"><strong>{lesson.title}</strong>{lesson.is_preview && <span className="preview-pill">Preview</span>}</div>{lesson.summary && <p className="lesson-row-summary">{lesson.summary}</p>}</li>)}</ul> : null}</div></article>)}</div> : <div className="inline-empty"><p>Course curriculum and Kithaab books become available inside the Student Portal after enrollment.</p></div>}
            </div>
          </div>
          <aside className="enroll-card">
            {isEnrolled && (
              <div className="enrolled-state" style={{ marginBottom: 16 }}>
                <p>You’re enrolled in this course.</p>
                <Link className="button button-primary button-full" href={`/portal?courseId=${course.id}#kithaab`}>Open Kithaab &amp; Learning <span aria-hidden="true">→</span></Link>
              </div>
            )}
            <CourseWhatsappEnroll
              courseTitle={course.title}
              courseCategory={course.category?.name || course.level}
              whatsappNumber={officialWhatsapp}
              scheduleHint={course.schedule_access}
            />
          </aside>
        </div>
      </div>
    </section>
  );
}
