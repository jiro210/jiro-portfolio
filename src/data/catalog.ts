/**
 * Content boundary for the public portfolio.
 * Phase 2 intentionally contains no invented project or pricing records.
 * Phase 3 replaces these empty reads with the published Supabase view.
 */
export type Project = {
  slug: string;
  title: string;
  category: string;
  summary: string;
  coverUrl: string;
  coverAlt: string;
  year?: number;
  featured?: boolean;
};

export type Service = {
  slug: string;
  name: string;
  summary: string;
  nameVi: string;
  summaryVi: string;
};

export const categories = [
  'Realistic Character',
  'Anime Character',
  'Creature Design',
  'Props & Hard Surface',
  'Cyborg / Mecha',
  'Dark Fantasy',
  'Environment / Architecture',
  '3D Product Visualization',
  'Animation & Video Showcase',
  'Digital Art / Artistic Renders',
] as const;

export const services: Service[] = [
  { slug: '3d-modeling', name: '3D Modeling', nameVi: 'Dựng hình 3D', summary: 'Characters, creatures, props and product forms shaped around the brief.', summaryVi: 'Tạo hình nhân vật, sinh vật, đạo cụ và sản phẩm theo brief.' },
  { slug: '3d-animation', name: '3D Animation', nameVi: 'Animation 3D', summary: 'Character motion, turntables and short sequences, scoped to the project.', summaryVi: 'Chuyển động nhân vật, turntable và phân đoạn ngắn theo phạm vi dự án.' },
  { slug: 'cinematic-commercial', name: 'Cinematic / Commercial', nameVi: 'Cinematic / Quảng cáo', summary: 'A visual sequence or product presentation with a cinematic finish.', summaryVi: 'Chuỗi hình ảnh hoặc phần trình bày sản phẩm với hoàn thiện điện ảnh.' },
  { slug: 'mmd-video', name: 'MMD Video', nameVi: 'Video MMD', summary: 'MikuMikuDance-style dance and motion videos with stage, camera and lighting, scoped to the brief.', summaryVi: 'Video MMD (MikuMikuDance) với vũ đạo, sân khấu, camera và ánh sáng, thực hiện theo brief.' },
];

export async function getPublishedProjects(): Promise<Project[]> {
  // This is deliberately empty until the Phase 3 public Supabase query is wired.
  return [];
}

export async function getProjectBySlug(_slug: string): Promise<Project | undefined> {
  return undefined;
}
