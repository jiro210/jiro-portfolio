/**
 * Public pricing-page content, taken from the owner's quote document (Báo giá & quy trình).
 * IMPORTANT: no amounts, percentages or deposit terms are published — price is "quote after brief" by the owner's choice.
 */
export type L10n = { en: string; vi: string };
export const L = (en: string, vi: string): L10n => ({ en, vi });

export const levels = [
  { id: 1, name: L('Level 1 · Simple', 'Cấp độ 1 · Đơn giản'), desc: L('Basic forms, clean lines, few parts and little pattern; one reference view or clear dimensions.', 'Hình khối cơ bản, đường nét gọn, ít bộ phận và ít họa tiết; 01 góc tham khảo hoặc thông số kích thước rõ ràng.'), days: L('2 – 4 working days', '2 – 4 ngày làm việc') },
  { id: 2, name: L('Level 2 · Medium', 'Cấp độ 2 · Trung bình'), desc: L('Many assembled parts or organic shapes; secondary details, cloth folds, hair locks or patterns (up to 1–2 accessories).', 'Nhiều chi tiết lắp ghép hoặc đường nét hữu cơ; chi tiết phụ, nếp vải, lọn tóc, hoa văn mức vừa (tối đa 1–2 phụ kiện).'), days: L('4 – 8 working days', '4 – 8 ngày làm việc') },
  { id: 3, name: L('Level 3 · Complex', 'Cấp độ 3 · Phức tạp'), desc: L('Production-grade detail: many mechanical parts, dense joints and cables, or sharp anatomy with layered outfits, armor and ornate carving.', 'Độ chi tiết cấp sản xuất: cơ khí nhiều linh kiện, khớp nối/dây dẫn dày đặc, hoặc giải phẫu sắc nét, nhiều tầng trang phục, giáp và chạm khắc cầu kỳ.'), days: L('2 – 4 working weeks', '2 – 4 tuần làm việc') },
] as const;

/** Illustrations of the levels (clay renders from the quote document). */
export const levelSets = [
  { title: L('Hard surface & products', 'Sản phẩm kỹ thuật & Hard surface'), items: [
    { img: '/pricing/hs-1.webp', label: L('Level 1 — clean basic forms, rounded edges', 'Cấp 1 — hình khối cơ bản, cạnh bo gọn') },
    { img: '/pricing/hs-2.webp', label: L('Level 2 — panels, buttons, joints', 'Cấp 2 — chia mảng, nút bấm, khớp nối') },
    { img: '/pricing/hs-3.webp', label: L('Level 3 — many mechanical parts, pistons, cables', 'Cấp 3 — cơ khí nhiều linh kiện, piston, dây dẫn') },
  ] },
  { title: L('Characters & creatures', 'Nhân vật & sinh vật'), items: [
    { img: '/pricing/ch-1.webp', label: L('Level 1 — bust or simple chibi', 'Cấp 1 — tượng bán thân / chibi tối giản') },
    { img: '/pricing/ch-2.webp', label: L('Level 2 — full-body stylized, medium outfit', 'Cấp 2 — toàn thân stylized, trang phục vừa') },
    { img: '/pricing/ch-3.webp', label: L('Level 3 — sharp anatomy, armor, ornate cloth', 'Cấp 3 — giải phẫu sắc nét, giáp, nếp vải cầu kỳ') },
  ] },
];

export const services = [
  { name: L('Hard surface & products', 'Sản phẩm kỹ thuật & Hard surface'), tiers: [L('Packaging, bottles, minimal accessories', 'Hộp bao bì, chai lọ, phụ kiện tối giản'), L('Handheld devices, appliances with panels and buttons (no CAD drawings)', 'Thiết bị cầm tay, đồ gia dụng có panel, nút bấm (chưa gồm bản vẽ CAD)'), L('Robot arms, drones, mecha, vehicles with dense mechanics', 'Cánh tay robot, drone, mecha, phương tiện cơ giới kết cấu dày đặc')] },
  { name: L('Characters & creatures', 'Nhân vật & sinh vật'), tiers: [L('Bust or simple chibi, few accessories (rigging not included)', 'Tượng bán thân hoặc chibi đơn giản, ít phụ kiện (chưa gồm rigging)'), L('Full-body stylized, outfit and hair, up to 1–2 accessories, standard standing pose', 'Toàn thân cách điệu, trang phục, tóc, tối đa 1–2 phụ kiện, tư thế đứng tiêu chuẩn'), L('Realistic or high-detail warrior/creature: sharp anatomy, layered armor, strand hair; high-poly sculpt delivered', 'Tả thực hoặc chiến binh/sinh vật chi tiết cao: giải phẫu sắc nét, nhiều lớp giáp, tóc tách sợi; bàn giao bản high-poly')] },
  { name: L('Sculpture & decor', 'Tượng điêu khắc & Decor'), tiers: [L('Display bases, small statues with little pattern', 'Đế trưng bày, tượng nhỏ ít hoa văn'), L('Organic forms, medium patterns', 'Khối hữu cơ, họa tiết mức vừa'), L('Ornate character statues / dioramas', 'Tượng nhân vật / diorama chạm khắc cầu kỳ')] },
  { name: L('Game items & assets', 'Vật phẩm & Asset game'), tiers: [L('A single minimal item', 'Một vật phẩm đơn lẻ tối giản'), L('Multi-detail items with clean mesh', 'Vật phẩm nhiều chi tiết, lưới gọn'), L('Hero item with complex multi-part structure', 'Vật phẩm chủ đạo, đa cấu trúc phức hợp')] },
  { name: L('Scenes & small environments', 'Bối cảnh & cảnh nhỏ'), tiers: [L('A light display layout', 'Bố cục trưng bày gọn nhẹ'), L('A corner of a space or a small room', 'Một góc không gian / phòng nhỏ'), L('Large scene with dense architecture and objects', 'Bối cảnh lớn, kiến trúc và vật thể dày đặc')] },
] as const;

export const addons = [
  { name: L('Retopology', 'Tối ưu lưới (Retopology)'), desc: L('Clean production-ready quad topology for games or animation, from a high-poly sculpt.', 'Đi lại lưới quad sạch chuẩn sản xuất cho game / diễn hoạt từ bản điêu khắc chi tiết cao.') },
  { name: L('UV unwrap', 'Trải UV'), desc: L('Tidy UV cuts and packing, optimised texel density per material group.', 'Cắt và sắp xếp UV gọn, tối ưu mật độ điểm ảnh theo nhóm chất liệu.') },
  { name: L('Materials & colour (PBR)', 'Chất liệu & màu sắc (PBR)'), desc: L('From base colour to realistic PBR surfaces at 2K–4K.', 'Từ màu cơ bản đến chất liệu PBR tả thực, độ phân giải 2K – 4K.') },
  { name: L('Still renders', 'Diễn họa ảnh tĩnh (Render)'), desc: L('Standard studio lighting and camera angle; advertising scenes quoted separately.', 'Ánh sáng và góc máy studio tiêu chuẩn; bối cảnh quảng cáo báo riêng.') },
  { name: L('Character rigging', 'Gắn xương nhân vật (Rigging)'), desc: L('Control skeleton for body motion up to facial expressions.', 'Bộ xương điều khiển chuyển động cơ thể đến biểu cảm khuôn mặt.') },
  { name: L('Short animation', 'Diễn hoạt ngắn (Animation)'), desc: L('Depends on duration, motion complexity and whether a rig already exists.', 'Tùy thời lượng, độ phức tạp chuyển động và tình trạng bộ xương sẵn có.') },
  { name: L('3D-print prep (STL)', 'Xử lý kỹ thuật in 3D (STL)'), desc: L('Watertight mesh, wall thickness, split joints and pegs; physical printing not included.', 'Làm kín bề mặt, tạo độ dày thành, chia khớp, chốt lắp ráp; chưa gồm chi phí in vật lý.') },
  { name: L('Source files & rights', 'Bàn giao file gốc & bản quyền'), desc: L('Project source files (.blend / .zpr) with editing rights or exclusive commercial transfer.', 'File dự án gốc (.blend / .zpr) kèm quyền chỉnh sửa hoặc chuyển giao độc quyền thương mại.') },
  { name: L('Priority schedule', 'Ưu tiên tiến độ gấp'), desc: L('Shorter delivery when you need it, subject to the production calendar.', 'Rút ngắn thời gian bàn giao, tùy lịch sản xuất thực tế.') },
] as const;

export const process = [
  { name: L('Brief & scope', 'Tiếp nhận brief & chốt gói'), work: L('Agree on purpose of use, size, deadline, references and file formats; receive a detailed scope quote.', 'Thống nhất mục đích sử dụng, kích thước, thời hạn, hình tham khảo, định dạng file; nhận báo giá chi tiết phạm vi.'), you: L('Confirm the quote and pay the deposit.', 'Xác nhận báo giá và đặt cọc.') },
  { name: L('Blockout', 'Dựng khối thô (Blockout)'), work: L('Overall shape, proportions, main dimensions and layout of parts; you get a blockout preview.', 'Hình dáng tổng thể, tỷ lệ, kích thước chính, bố cục bộ phận; gửi ảnh xem trước dạng khối thô.'), you: L('Approve proportions & layout.', 'Duyệt tỷ lệ & bố cục.') },
  { name: L('Detail', 'Hoàn thiện chi tiết (Detail)'), work: L('Sculpt and finish surface detail to the agreed level, with interim updates to stay on brief.', 'Điêu khắc, hoàn thiện chi tiết bề mặt theo cấp độ đã chốt; gửi bản cập nhật trung gian.'), you: L('Consolidated feedback per round — up to 2 small revision rounds.', 'Góp ý tổng hợp theo đợt — tối đa 02 vòng chỉnh sửa nhỏ.') },
  { name: L('Final & delivery', 'Hoàn tất & bàn giao'), work: L('Final fixes, technical check of mesh/export formats (.FBX, .OBJ, .STL, renders) and packaging.', 'Chỉnh sửa cuối, kiểm tra kỹ thuật lưới/định dạng xuất (.FBX, .OBJ, .STL, ảnh render), đóng gói dữ liệu.'), you: L('Final payment before the full delivery package.', 'Thanh toán phần còn lại trước khi nhận trọn bộ file.') },
] as const;

export const tvc = {
  title: L('Product 3D commercials (TVC)', 'TVC sản phẩm 3D'),
  lead: L('Cosmetics and product spots: modelling, materials, set, animation, FX and render through to the final cut.', 'TVC mỹ phẩm / sản phẩm: từ model, chất liệu, dựng set, animation, FX đến render và hoàn thiện.'),
  lengths: [L('15 s · 3–4 shots', '15s · 3–4 shot'), L('30 s · 5–7 shots', '30s · 5–7 shot'), L('60 s · 10–18 shots', '60s · 10–18 shot')],
  tiers: [
    { name: L('Basic', 'Cơ bản'), desc: L('Simple product model, basic effects (cream texture, 360° jar turn); decent studio light; no characters or complex scenes.', 'Model sản phẩm đơn giản, hiệu ứng cơ bản (kết cấu kem, lọ quay 360°); ánh sáng studio ổn; không nhân vật hay cảnh phức tạp.') },
    { name: L('Intermediate', 'Trung cấp'), desc: L('Smooth animation simulating the product effect (skin absorption, foam, serum flow); cinematic light, brand-accurate colour, a simple script.', 'Animation mượt mô phỏng tác dụng sản phẩm (thẩm thấu da, tạo bọt, dòng chảy serum); ánh sáng cinematic, màu chuẩn thương hiệu, có kịch bản đơn giản.') },
    { name: L('Premium', 'Cao cấp'), desc: L('Complex effects (nutrient particles entering skin, skin texture change), photorealistic materials, brand-synced graphics, multiple cuts per platform.', 'Hiệu ứng phức tạp (phân tử đi vào da, biến đổi kết cấu da), chất liệu photorealistic, đồ họa đồng bộ nhận diện thương hiệu, nhiều phiên bản cắt cho từng nền tảng.') },
  ],
  steps: [
    [L('Brief & scope', 'Tiếp nhận & chốt'), L('Brief, storyboard and references; shot list and scope locked.', 'Nhận brief, storyboard, reference; chốt shot list và phạm vi.'), L('Confirm & deposit', 'Xác nhận và cọc')],
    [L('Product modelling', 'Modelling sản phẩm'), L('Bottle, cap, pump, label; white render first, then detail.', 'Model chai, nắp, vòi, nhãn; gửi ảnh render trắng rồi lên chi tiết.'), L('Approve shape & proportions', 'Duyệt hình dáng, tỉ lệ')],
    [L('Material, texture, label', 'Material, texture, nhãn'), L('Glass, plastic, metal, printed label; one finished still.', 'Thủy tinh, nhựa, kim loại, nhãn in; gửi 1 ảnh tĩnh hoàn chỉnh.'), L('Approve material & colour', 'Duyệt chất liệu và màu')],
    [L('Set, props & camera blockout', 'Dựng set, đạo cụ & blockout camera'), L('Scene, camera placement, rough motion test.', 'Dựng cảnh, đặt camera, chạy thử chuyển động thô.'), L('Approve layout, camera, rhythm — the key milestone', 'Duyệt bố cục, camera, nhịp (mốc quan trọng nhất)')],
    [L('Animation & camera', 'Animation & camera'), L('Final motion, timing and easing per the approved version.', 'Hoàn thiện chuyển động, timing, easing theo bản đã duyệt.'), null],
    [L('FX: liquid, cream, particles', 'FX chất lỏng, kem, hạt'), L('One test shot first, then simulate the rest once timing is locked.', 'Test 1 shot trước, mô phỏng các shot còn lại khi timing đã khóa.'), L('Approve FX test', 'Duyệt test FX')],
    [L('Lighting', 'Lighting'), L('Lit shot by shot; one frame rendered per shot.', 'Lên sáng từng shot, render 1 frame mỗi shot.'), L('Approve light & colour', 'Duyệt ánh sáng, màu')],
    [L('Render', 'Render'), L('Multi-pass render (beauty, reflection, depth, mask).', 'Render nhiều pass (beauty, reflection, depth, mask).'), null],
    [L('Comp, grade, titles, music', 'Comp, grade, chữ & logo, nhạc'), L('Combine passes, grade, add titles and logo, add the music you provide.', 'Ghép pass, chỉnh màu, thêm chữ, logo, ghép nhạc khách cung cấp.'), null],
    [L('Revisions & delivery', 'Sửa & bàn giao'), L('Watermarked preview, up to 2 revision rounds, final files and aspect ratios.', 'Bản preview có watermark, sửa tối đa 2 vòng, xuất file cuối và các tỉ lệ khung hình.'), L('Final approval', 'Duyệt cuối')],
  ],
  excluded: L('Not included: storyboard, concept, licensed music, voice-over, live-action filming.', 'Chưa gồm: storyboard, concept, nhạc bản quyền, voiceover, quay thật.'),
  examples: 'https://drive.google.com/drive/folders/1BjvgUl-fs_lrne0iznZ3lWh7Clx4iQDO?usp=sharing',
};

export const terms = [
  L('Revisions: up to 2 small rounds, each on one consolidated feedback list per stage. Anything that deviates from the agreed brief is fixed free of charge.', 'Chỉnh sửa: tối đa 02 vòng nhỏ, mỗi vòng trên một danh sách phản hồi tổng hợp cho từng giai đoạn. Mọi sai lệch so với brief đã thống nhất được sửa miễn phí.'),
  L('Out of scope: changing the overall layout or concept, resizing after the Blockout is approved, or adding details/formats beyond the agreement is quoted (cost and time) before work continues.', 'Ngoài phạm vi: đổi bố cục tổng thể, đổi concept, chỉnh kích thước sau khi duyệt Blockout, hoặc thêm chi tiết/định dạng ngoài thỏa thuận sẽ được báo chi phí và thời gian trước khi làm.'),
  L('Previews during production are exported at standard resolution; final and source files are delivered after full payment.', 'Ảnh xem trước trong quá trình làm xuất ở độ phân giải tiêu chuẩn; file thành phẩm và file nguồn được bàn giao sau khi thanh toán đủ.'),
  L('If a project is paused or cancelled midway, cost is settled on the work actually completed.', 'Nếu tạm dừng hoặc hủy giữa chừng, chi phí được tính theo khối lượng công việc thực tế đã hoàn thành.'),
  L('Time waiting for your feedback does not count toward production time.', 'Thời gian chờ phản hồi nghiệm thu của khách không tính vào tiến độ sản xuất.'),
];
