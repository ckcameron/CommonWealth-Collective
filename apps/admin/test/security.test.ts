import test from 'node:test'
import assert from 'node:assert/strict'
import {isAdminReader,isAdminWriter,safeMinutes,formatHours,escapeHtml,normalizeRoleList} from '../src/security.js'
test('directors are read-only',()=>{assert.equal(isAdminReader(['director']),true);assert.equal(isAdminWriter(['director']),false)})
test('manager and admin can write',()=>{assert.equal(isAdminWriter(['manager']),true);assert.equal(isAdminWriter(['admin']),true);assert.equal(isAdminReader(['member']),false)})
test('minutes are bounded to nonnegative safe integers',()=>{assert.equal(safeMinutes('61'),61);assert.equal(safeMinutes(-1),0);assert.equal(safeMinutes('x'),0);assert.equal(safeMinutes(Number.MAX_SAFE_INTEGER+1),0)})
test('hours format without losing remainder',()=>{assert.equal(formatHours(125),'2h 5m')})
test('HTML values are escaped',()=>{assert.equal(escapeHtml('<script a="x">\'&</script>'),'&lt;script a=&quot;x&quot;&gt;&#39;&amp;&lt;/script&gt;')})
test('role normalization drops unknown roles and duplicates',()=>{assert.deepEqual(normalizeRoleList(['manager','manager','root']),['manager'])})
