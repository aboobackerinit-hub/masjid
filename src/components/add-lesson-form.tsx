import { addLessonAction } from "@/app/portal/teaching/actions";

type ModuleOption = { id: string; title: string };

export function AddLessonForm({ courseId, modules }: { courseId: string; modules: ModuleOption[] }) {
  return <details className="lesson-editor"><summary>Add a lesson <span aria-hidden="true">＋</span></summary><form action={addLessonAction} className="lesson-editor-form">
    <input type="hidden" name="courseId" value={courseId} />
    <label>Module<select name="moduleId" defaultValue=""><option value="">Create a new module</option>{modules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}</select></label>
    <label>New module title<input name="moduleTitle" maxLength={120} placeholder="Used when creating a module" /></label>
    <label>Lesson title<input name="lessonTitle" required minLength={2} maxLength={150} placeholder="Lesson title" /></label>
    <label>Video URL (optional, HTTPS)<input name="videoUrl" type="url" maxLength={1000} placeholder="https://youtube.com/... or https://.../video.mp4" /></label>
    <label>PDF / Notes URL (optional, HTTPS)<input name="pdfUrl" type="url" maxLength={1000} placeholder="https://.../notes.pdf" /></label>
    <label>Lesson summary<textarea name="lessonSummary" rows={2} maxLength={2000} placeholder="What will this lesson cover?" /></label>
    <label className="checkbox-label"><input name="isPreview" type="checkbox" /> Make this lesson a free preview</label>
    <button className="button button-outline" type="submit">Save lesson</button>
  </form></details>;
}
