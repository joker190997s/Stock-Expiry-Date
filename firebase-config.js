/* ตั้งค่าโหมดออนไลน์ (Firebase)
 * - ปล่อยเป็น `export default null;` = แอปทำงานแบบเดิม เก็บข้อมูลในเครื่องเท่านั้น
 * - เมื่อกรอกค่าด้านล่างแล้ว ทุกคนที่เปิดลิงก์จะเห็นข้อมูลชุดเดียวกัน
 *   และเฉพาะอีเมลเจ้าของ (ownerEmail) ที่เข้าสู่ระบบแล้วเท่านั้นที่นำเข้า/ล้างข้อมูลได้
 * ดูขั้นตอนใน "ตั้งค่าออนไลน์.txt"
 *
 * ตัวอย่าง:
 * export default {
 *   ownerEmail: "you@gmail.com",
 *   firebase: {
 *     apiKey: "...", authDomain: "xxx.firebaseapp.com", projectId: "xxx",
 *     storageBucket: "xxx.appspot.com", messagingSenderId: "...", appId: "..."
 *   }
 * };
 */
export default null;
