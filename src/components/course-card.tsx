import Link from "next/link";
import { enrollFreeCourse } from "@/app/courses/actions";
import { type Course } from "@/lib/courses";

export function CourseCard({ course, compact = false, showJoinAction = false, userId, enrolled = false }: { course: Course; compact?: boolean; showJoinAction?: boolean; userId?: string | null; enrolled?: boolean }) {
  const isFreeCourse = Number(course.price_inr) === 0 && !course.pricing_tiers?.length;

  return (
    <article className={`course-card${compact ? " course-card-compact" : ""}`}>
      <Link className="course-art" href={`/courses/${course.slug}`} aria-label={`View ${course.title}`}>
        {course.thumbnail_url ? (
          <img className="course-art-image" src={course.thumbnail_url} alt={course.title} loading="lazy" />
        ) : (
          <>
            <span className="course-art-orbit" />
            <span className="course-art-arch" />
            <span className="course-art-label">{course.category?.name || course.level || "Guided learning"}</span>
            <span className="course-art-index">{String(course.title.charAt(0)).toUpperCase()}</span>
          </>
        )}
      </Link>
      <div className="course-card-content">
        <div className="course-meta">
          <span>{course.category?.name || course.level || "Guided learning"}</span>
          {course.language ? (
            <>
              <span className="meta-dot" />
              <span>{course.language}</span>
            </>
          ) : null}
        </div>
        <h3><Link href={`/courses/${course.slug}`}>{course.title}</Link></h3>
        {course.subtitle && <p className="course-subtitle">{course.subtitle}</p>}
        <p>{course.summary || "A structured course designed to help you learn at a steady pace."}</p>
        {showJoinAction ? <div className="course-card-actions">
          {enrolled ? <Link className="button button-primary button-full" href="/portal">Enrolled · Open learning</Link>
            : isFreeCourse ? userId
              ? <form action={enrollFreeCourse}><input type="hidden" name="courseId" value={course.id} /><button className="button button-primary button-full" type="submit">Join free course <span aria-hidden="true">→</span></button></form>
              : <Link className="button button-primary button-full" href={`/login?next=/courses/${course.slug}`}>Join free course <span aria-hidden="true">→</span></Link>
              : <Link className="button button-primary button-full" href={`/courses/${course.slug}`}>View details &amp; enroll <span aria-hidden="true">→</span></Link>}
        </div> : <Link className="text-link" href={`/courses/${course.slug}`}>View course <span aria-hidden="true">→</span></Link>}
      </div>
    </article>
  );
}
