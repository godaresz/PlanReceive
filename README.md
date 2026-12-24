# PlanReceive: งานที่ต้อง Manual Receive

เว็บแสดงงานที่ Due Date ในระบบผิดปี จัดกลุ่มตามรถที่จะเข้า ข้อมูลมาจาก Excel ที่ดาวน์โหลด ReceivingPlan ทุก 15 นาที

**ข้อมูลใน repo นี้เป็น public** ใครก็เปิดดูได้ รวมถึงข้อมูลเก่าในประวัติ git

## ติดตั้งบนเครื่องที่รัน Excel (ครั้งเดียว)
1. สร้าง token ที่ GitHub: Settings > Developer settings > Fine-grained tokens
   - Repository access: เฉพาะ `PlanReceive`
   - Permissions: Contents = Read and write
2. วางไฟล์ในโฟลเดอร์ `tools/` ทั้ง 3 ไฟล์ไว้ที่ `Desktop\Auto Data\ReceivingPlan\` (ที่เดียวกับ `ReceivingPlan_latest.csv`)
3. ดับเบิลคลิก `setup-token.bat` แล้ววาง token
4. ดับเบิลคลิก `publish-now.bat` ต้องขึ้น `OK ส่งขึ้นเว็บแล้ว`
5. ใน Excel กด Alt+F11 ลบโมดูล `modReceivingPlan` เดิม แล้ว File > Import File เลือก `modReceivingPlan.bas` ตัวใหม่ และบันทึก

หลังจากนั้นมาโครส่งขึ้นเว็บเองทุกรอบ เว็บเปลี่ยนตามใน 1-3 นาที

## ถ้าเว็บเตือนว่าข้อมูลไม่อัปเดต
1. Excel ยังเปิดอยู่ไหม ชีต `Log` มี ERROR ไหม
2. ดู `publish.log` ข้างไฟล์ CSV ถ้าบอกว่า token หมดอายุ ให้ทำข้อ 1 และ 3 ใหม่

## สำหรับแก้เว็บ
- `site/js/logic.js` กฎคัดงาน · `site/js/app.js` หน้าจอ · ทดสอบด้วย `npm test`
- `?demo` ท้าย URL = ข้อมูลสมมติ
- push เข้า `main` = ขึ้นเว็บ
