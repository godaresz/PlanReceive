# PlanReceive: งานที่ต้อง Manual Receive

เว็บแสดงงานที่ Due Date ในระบบผิดปี จัดกลุ่มตามรถที่จะเข้า ข้อมูลมาจาก Excel ที่ดาวน์โหลด ReceivingPlan ทุก 15 นาที

**ข้อมูลใน repo นี้เป็น public** ใครก็เปิดดูได้ รวมถึงข้อมูลเก่าในประวัติ git

## ติดตั้งบนเครื่องที่รัน Excel (ครั้งเดียว)
1. สร้าง token ที่ GitHub: Settings > Developer settings > Fine-grained tokens
   - Repository access: เฉพาะ `PlanReceive`
   - Permissions: Contents = Read and write
2. โหลด repo นี้เป็น zip แล้วแตกไว้ที่ Desktop จะได้โฟลเดอร์ `PlanReceive-main` (ห้ามลบหรือเปลี่ยนชื่อ) หรือวาง 3 ไฟล์ใน `tools/` ไว้ข้างไฟล์ Excel ก็ได้
3. ใน `tools` ดับเบิลคลิก `setup-token.bat` แล้ววาง token
4. เปิดไฟล์ `ReceivingPlan_AutoDownload.xlsm` ตัวใหม่ กด Enable Content แล้วดูชีต `Log` ต้องขึ้น OK ทั้ง `RecvPlan` และ `Web`

`publish-now.bat` ใช้ส่งไฟล์ CSV ล่าสุดขึ้นเว็บเองโดยไม่รอรอบ

หลังจากนั้นมาโครส่งขึ้นเว็บเองทุกรอบ เว็บเปลี่ยนตามใน 1-3 นาที

## ถ้าเว็บเตือนว่าข้อมูลไม่อัปเดต
1. Excel ยังเปิดอยู่ไหม ชีต `Log` มี ERROR ไหม
2. ดูแถว `Web` ในชีต `Log` หรือ `publish.log` ในโฟลเดอร์ `tools` ถ้าบอกว่า token หมดอายุ ให้ทำข้อ 1 และ 3 ใหม่ (ข้อติดตั้ง)

## ปุ่ม "รับแล้วทั้ง Supplier" (ตั้งค่าใน Firebase ครั้งเดียว)
ใช้โปรเจกต์ Firebase เดียวกับ PlanDelivery เก็บที่ `manualreceive/marks`
1. Authentication > Settings > User actions: ปิด "Enable create (sign-up)"
2. Authentication > Users > Add user: `receive@delivery.co` แล้วตั้งรหัสทีมรับ (ห้ามใส่รหัสใน repo)
3. Firestore > Rules: เพิ่มส่วนนี้ก่อน `match /{document=**}` แล้ว Publish (อย่าลบของ PlanDelivery)
```text
    // PlanReceive (Manual Receive page): anyone can see the marks, only the receiving team's account can change them
    match /manualreceive/marks {
      allow get: if true;
      allow create, update: if request.auth != null && request.auth.token.email == 'receive@delivery.co'
        && request.resource.data.keys().hasOnly(['m']) && request.resource.data.m is map;
    }
```
เปลี่ยนรหัส = ลบ user แล้วสร้างใหม่ด้วยชื่อเดิม

## สำหรับแก้เว็บ
- `site/js/logic.js` กฎคัดงาน · `site/js/marks.js` ปุ่มรับแล้ว (Firestore) · `site/js/app.js` หน้าจอ · ทดสอบด้วย `npm test`
- `?demo` ท้าย URL = ข้อมูลสมมติ
- push เข้า `main` = ขึ้นเว็บ
