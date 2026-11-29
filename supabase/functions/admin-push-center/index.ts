import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const CLASS_GROUPS = new Set(["first_science", "third_biology", "third_geology"]);
const MAX_RECIPIENTS = 500;

function deviceLabel(userAgent: string | null): string {
  const ua = String(userAgent || "").toLowerCase();
  if (!ua) return "جهاز غير محدد";
  if (/ipad|iphone|ipod/.test(ua)) return "iPhone / iPad";
  if (/android/.test(ua)) return "Android";
  if (/windows/.test(ua)) return "Windows";
  if (/macintosh|mac os/.test(ua)) return "macOS";
  if (/linux/.test(ua)) return "Linux";
  return "جهاز آخر";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ success: false, message: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) {
    console.error("Admin push center: missing Supabase server configuration");
    return json({ success: false, message: "إعدادات الخادم غير مكتملة." }, 500);
  }

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) {
    return json({ success: false, message: "يجب تسجيل الدخول أولاً." }, 401);
  }

  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await caller.auth.getUser();
  if (authError || !authData.user?.email) {
    return json({ success: false, message: "جلسة الدخول غير صالحة. سجّل الدخول مرة أخرى." }, 401);
  }

  const callerPhone = authData.user.email.split("@")[0];
  const { data: profile, error: profileError } = await admin
    .from("students").select("id,role").eq("phone", callerPhone).maybeSingle();
  if (profileError || String(profile?.role || "").trim().toLowerCase() !== "admin") {
    return json({ success: false, message: "هذه الصفحة متاحة لحسابات الإدارة فقط." }, 403);
  }

  // The permission is re-checked server-side; browser visibility is never trusted.
  const { data: allowed, error: permissionError } = await caller.rpc(
    "has_admin_permission", { p_permission: "students" },
  );
  if (permissionError || allowed !== true) {
    return json({ success: false, message: "لا تملك صلاحية إدارة الطلاب والإشعارات." }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return json({ success: false, message: "بيانات الطلب غير صحيحة." }, 400); }

  if (body.action === "list") {
    const { data: students, error: studentsError } = await admin.from("students")
      .select("id,full_name,phone,class_group,activated,created_at,role")
      .eq("activated", true).is("archived_at", null)
      .order("full_name", { ascending: true }).limit(2000);
    if (studentsError) {
      console.error("Admin push student list failed", studentsError.message);
      return json({ success: false, message: "تعذر تحميل قائمة الطلاب." }, 500);
    }

    const activeStudents = (students || []).filter((student: { role?: string | null }) => String(student.role || "").trim().toLowerCase() !== "admin");
    const ids = activeStudents.map((student: { id: number }) => student.id);
    let subscriptions: Array<{ student_id: number; updated_at: string | null; user_agent: string | null }> = [];
    if (ids.length) {
      const { data, error } = await admin.from("push_subscriptions")
        .select("student_id,updated_at,user_agent").in("student_id", ids);
      if (error) {
        console.error("Admin push subscription list failed", error.message);
        return json({ success: false, message: "تعذر تحميل حالة الأجهزة المسجلة." }, 500);
      }
      subscriptions = data || [];
    }

    const byStudent = new Map<number, typeof subscriptions>();
    for (const item of subscriptions) {
      const current = byStudent.get(item.student_id) || [];
      current.push(item);
      byStudent.set(item.student_id, current);
    }

    const result = activeStudents.map((student: Record<string, unknown>) => {
      const devices = byStudent.get(Number(student.id)) || [];
      const labels = [...new Set(devices.map(item => deviceLabel(item.user_agent)))];
      const lastSeen = devices.map(item => item.updated_at).filter(Boolean).sort().reverse()[0] || null;
      return {
        id: student.id,
        full_name: student.full_name || "طالب بدون اسم",
        phone: student.phone || "",
        class_group: student.class_group || "",
        device_count: devices.length,
        device_labels: labels,
        last_registered_at: lastSeen,
        push_status: devices.length ? "subscribed" : "not_registered",
      };
    });

    return json({
      success: true,
      students: result,
      summary: {
        active_students: result.length,
        subscribed_students: result.filter(item => item.device_count > 0).length,
        not_registered_students: result.filter(item => item.device_count === 0).length,
        registered_devices: subscriptions.length,
      },
      checked_at: new Date().toISOString(),
    });
  }

  if (body.action === "request_activation") {
    const target = String(body.target || "");
    let query = admin.from("students")
      .select("id,full_name,class_group,role")
      .eq("activated", true).is("archived_at", null);
    if (target === "class") {
      const classGroup = String(body.class_group || "");
      if (!CLASS_GROUPS.has(classGroup)) return json({ success: false, message: "اختر صفًا دراسيًا صحيحًا." }, 400);
      query = query.eq("class_group", classGroup);
    } else if (target === "selected") {
      const rawIds = Array.isArray(body.student_ids) ? body.student_ids : [];
      const ids = [...new Set(rawIds.map(value => Number(value)).filter(value => Number.isSafeInteger(value) && value > 0))];
      if (!ids.length || ids.length > MAX_RECIPIENTS) return json({ success: false, message: "حدد طالبًا واحدًا على الأقل وبحد أقصى 500 طالب." }, 400);
      query = query.in("id", ids);
    } else if (target !== "all") {
      return json({ success: false, message: "حدد طريقة إرسال صحيحة." }, 400);
    }

    const { data: matched, error: matchedError } = await query.order("id", { ascending: true }).limit(MAX_RECIPIENTS + 1);
    if (matchedError) {
      console.error("Push activation recipient lookup failed", matchedError.message);
      return json({ success: false, message: "تعذر تحديد الطلاب المستهدفين." }, 500);
    }
    const eligible = (matched || []).filter((student: { role?: string | null }) => String(student.role || "").trim().toLowerCase() !== "admin");
    if (eligible.length > MAX_RECIPIENTS) return json({ success: false, message: "عدد الطلاب يتجاوز الحد المسموح في الطلب الواحد (500)." }, 413);
    if (!eligible.length) return json({ success: false, message: "لا يوجد طلاب نشطون ضمن الاختيار المحدد." }, 404);

    const ids = eligible.map(student => student.id);
    const { data: subscriptions, error: subscriptionsError } = await admin.from("push_subscriptions")
      .select("student_id").in("student_id", ids);
    if (subscriptionsError) {
      console.error("Push activation subscription lookup failed", subscriptionsError.message);
      return json({ success: false, message: "تعذر التحقق من اشتراكات الطلاب." }, 500);
    }
    const subscribed = new Set((subscriptions || []).map(row => Number(row.student_id)));
    const unregistered = eligible.filter(student => !subscribed.has(Number(student.id)));
    if (!unregistered.length) {
      return json({ success: true, requested: 0, already_subscribed: eligible.length, already_pending: 0, message: "كل الطلاب لديهم اشتراك مسجل بالفعل." });
    }

    const { data: pendingRows, error: pendingError } = await admin.from("notifications")
      .select("student_id").eq("type", "push_activation_request").eq("is_read", false)
      .in("student_id", unregistered.map(student => student.id));
    if (pendingError) {
      console.error("Push activation pending lookup failed", pendingError.message);
      return json({ success: false, message: "تعذر التحقق من طلبات التفعيل السابقة." }, 500);
    }
    const pending = new Set((pendingRows || []).map(row => Number(row.student_id)));
    const fresh = unregistered.filter(student => !pending.has(Number(student.id)));
    if (!fresh.length) {
      return json({ success: true, requested: 0, already_subscribed: subscribed.size, already_pending: unregistered.length, message: "يوجد طلب تفعيل غير مقروء بالفعل لدى الطلاب المحددين." });
    }

    const rows = fresh.map(student => ({
      student_id: student.id,
      title: "فعّل إشعارات منصة د. يوسف نافع",
      message: "فعّل إشعارات المنصة ليصلك كل جديد عن المحاضرات والامتحانات والنتائج حتى عندما لا تكون المنصة مفتوحة. اضغط «تفعيل الإشعارات الآن» من داخل المنصة.",
      type: "push_activation_request",
      is_read: false,
    }));
    const { error: insertError } = await admin.from("notifications").insert(rows);
    if (insertError) {
      console.error("Push activation request insert failed", insertError.message);
      return json({ success: false, message: "تعذر حفظ طلبات التفعيل." }, 500);
    }
    return json({
      success: true,
      requested: fresh.length,
      already_subscribed: subscribed.size,
      already_pending: unregistered.length - fresh.length,
      message: "تم إنشاء طلب التفعيل داخل المنصة. سيظهر للطلاب عند دخولهم، ولن يظهر كإشعار Push على جهاز غير مسجل أصلًا.",
    });
  }

  if (body.action !== "send") {
    return json({ success: false, message: "العملية المطلوبة غير معروفة." }, 400);
  }

  const title = String(body.title || "").trim();
  const message = String(body.message || "").trim();
  if (!title || title.length > 120) {
    return json({ success: false, message: "اكتب عنوانًا للإشعار لا يتجاوز 120 حرفًا." }, 400);
  }
  if (!message || message.length > 500) {
    return json({ success: false, message: "اكتب نص الإشعار بحيث لا يتجاوز 500 حرف." }, 400);
  }

  const target = String(body.target || "");
  let query = admin.from("students")
    .select("id,full_name,class_group,role")
    .eq("activated", true).is("archived_at", null);

  if (target === "class") {
    const classGroup = String(body.class_group || "");
    if (!CLASS_GROUPS.has(classGroup)) {
      return json({ success: false, message: "اختر صفًا دراسيًا صحيحًا." }, 400);
    }
    query = query.eq("class_group", classGroup);
  } else if (target === "selected") {
    const rawIds = Array.isArray(body.student_ids) ? body.student_ids : [];
    const ids = [...new Set(rawIds.map(value => Number(value)).filter(value => Number.isSafeInteger(value) && value > 0))];
    if (!ids.length || ids.length > MAX_RECIPIENTS) {
      return json({ success: false, message: "حدد طالبًا واحدًا على الأقل وبحد أقصى 500 طالب." }, 400);
    }
    query = query.in("id", ids);
  } else if (target !== "all") {
    return json({ success: false, message: "حدد طريقة إرسال صحيحة." }, 400);
  }

  const { data: recipients, error: recipientsError } = await query
    .order("id", { ascending: true }).limit(MAX_RECIPIENTS + 1);
  if (recipientsError) {
    console.error("Admin push recipient lookup failed", recipientsError.message);
    return json({ success: false, message: "تعذر تحديد الطلاب المستهدفين." }, 500);
  }
  const eligibleRecipients = (recipients || []).filter((student: { role?: string | null }) => String(student.role || "").trim().toLowerCase() !== "admin");
  if (!eligibleRecipients.length) {
    return json({ success: false, message: "لا يوجد طلاب نشطون ضمن الاختيار المحدد." }, 404);
  }
  if (eligibleRecipients.length > MAX_RECIPIENTS) {
    return json({ success: false, message: "عدد الطلاب يتجاوز الحد المسموح للإرسال الواحد." }, 413);
  }

  const rows = eligibleRecipients.map(student => ({
    student_id: student.id,
    title,
    message,
    type: "info",
    is_read: false,
  }));

  const { error: insertError } = await admin.from("notifications").insert(rows);
  if (insertError) {
    console.error("Admin push notification insert failed", insertError.message);
    return json({ success: false, message: "تعذر حفظ الإشعارات. لم يتم تأكيد الإرسال." }, 500);
  }

  const { data: subscriptionRows, error: subscriptionCountError } = await admin
    .from("push_subscriptions").select("student_id").in("student_id", eligibleRecipients.map(student => student.id));
  const registeredDevices = subscriptionCountError ? null : (subscriptionRows || []).length;

  return json({
    success: true,
    recipients: eligibleRecipients.length,
    registered_devices: registeredDevices,
    message: "تم حفظ الإشعار للطلاب المستهدفين، وبدأ النظام محاولة إرساله للأجهزة المسجلة.",
  });
});
