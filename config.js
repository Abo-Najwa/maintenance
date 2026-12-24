'use strict';
/* بيانات مشروع Supabase. المفتاح هنا هو publishable وهو آمن داخل الموقع
   لأن الصلاحيات محمية في القاعدة. لا تضع مفتاح secret أو service_role هنا أبداً */
const SUPABASE_URL = 'https://bmwbahfvqimdzcrbdluz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_nj1ADviqc3gbVNRYicW8Eg_hGB4Cwxp';

/* الحسابات اللي تنضاف من داخل النظام تدخل باسم المستخدم فقط، وإيميلها يتكون من هذا النطاق.
   لازم يطابق الموجود في supabase/functions/manage-user/index.ts */
const STAFF_DOMAIN = 'staff.hms.internal';
