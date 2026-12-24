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
ใช้โปรเจกต์ Firebase เดียวกับ PlanDelivery เก็บที่ `manualreceive/marks` คนกดใส่รหัสพนักงานและชื่อ นามสกุล ไม่มีรหัสผ่าน

Firestore > Rules: ใส่ส่วนนี้ก่อน `match /{document=**}` แล้ว Publish (อย่าลบของ PlanDelivery)
```text
    // PlanReceive (Manual Receive page): no login, whoever presses types an employee code and full name.
    // One save can change only a few marks, so nobody can wipe the whole list in one go.
    match /manualreceive/marks {
      function okMarks() {
        let d = request.resource.data;
        return d.keys().hasOnly(['m', 'by', 'name', 'at']) && d.by is string && d.by.matches('^[A-Z0-9]{4,10}$')
          && d.name is string && d.name.size() >= 3 && d.name.size() <= 80
          && d.at == request.time && d.m is map && d.m.size() <= 300;
      }
      allow get: if true;
      allow create: if okMarks() && request.resource.data.m.size() <= 1;
      allow update: if okMarks() && request.resource.data.m.diff(resource.data.m).affectedKeys().size() <= 6;
    }
```

## จำนวนเครื่องที่เปิดเว็บอยู่
ใช้ Realtime Database ของ Firebase เดียวกัน ที่ `mrOnline` (PlanDelivery ใช้ `online`) ไม่เก็บชื่อ ถ้ายังไม่วาง rules ตัวเลขจะไม่แสดง

Realtime Database > Rules: เพิ่มส่วนนี้ก่อน `"onlineU"` แล้ว Publish (อย่าลบของ PlanDelivery)
```text
    "mrOnline": {
      ".read": true,
      "$id": {
        ".write": true,
        ".validate": "!newData.exists() || newData.hasChildren(['d', 'm', 't'])",
        "d": { ".validate": "newData.isString() && newData.val().length <= 16" },
        "m": { ".validate": "newData.isBoolean()" },
        "t": { ".validate": "newData.isNumber()" },
        "$other": { ".validate": false }
      }
    },
```

## สำหรับแก้เว็บ
- `site/js/logic.js` กฎคัดงาน · `site/js/marks.js` ปุ่มรับแล้ว (Firestore) · `site/js/app.js` หน้าจอ · ทดสอบด้วย `npm test`
- รูปในหน้า "วิธีใช้" อยู่ใน `site/help/` เปลี่ยนปุ่มแล้วให้ถ่ายใหม่ด้วย `tools/help-shots.cjs`
- `?demo` ท้าย URL = ข้อมูลสมมติ
- push เข้า `main` = ขึ้นเว็บ
