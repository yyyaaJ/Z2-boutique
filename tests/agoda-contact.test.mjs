import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Exercise the staff app's search and edit code without connecting to Firebase.
const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const functions = ['escapeHtml','isAgodaBooking','getAgodaBookingId','runSearch','populateBookingContact']
  .map(name => {
    const start = page.indexOf('function ' + name + '(');
    return start < 0 ? '' : page.slice(start, page.indexOf('\n}', start) + 2);
  }).join('\n');

function check(key, booking, query, expected) {
  const fields = {};
  const context = {
    document: {getElementById: id => fields[id] ??= {style:{}, classList:{add(){}}}},
    bookings: {[key]: {room:'102', name:'Sample', ...booking}},
    isStayingToday: () => false, T: s => s
  };
  runInNewContext(functions, context);
  context.runSearch(query);
  const detail = fields.searchList.innerHTML.match(/class="si-detail">([^<]*)/)?.[1];
  assert.ok(detail, 'Expected a matching search result');
  if (expected) {
    assert.ok(detail.includes('Agoda Booking ID: ' + expected), detail);
    assert.equal(detail.split(expected).length, 2, 'Show the ID only once');
  } else assert.doesNotMatch(detail, /Booking ID/);
  context.populateBookingContact(booking, key);
  assert.equal(fields.f_agoda_id.value, expected);
  assert.equal(fields.f_phone.value, booking.phone ?? '');
  context.populateBookingContact();
  assert.equal(fields.f_agoda_id.value, '');
  return detail;
}

test('imported booking without a phone shows the ID by number and name', () => {
  for (const query of ['9000123456','Sample']) {
    check('record', {externalBookingId:9000123456,isAgoda:true}, query, '9000123456');
  }
});
test('a distinct phone stays visible and a repeated ID appears once', () => {
  const booking = {externalBookingId:'0012345678',phone:'0801234567',isAgoda:true};
  assert.match(check('record',booking,booking.phone,booking.externalBookingId), /0801234567/);
  check('record',{...booking,phone:booking.externalBookingId},'sample',booking.externalBookingId);
});
test('worker keys recover missing IDs on single and multi-room bookings', () => {
  for (const key of ['agoda_9000123456','agoda_9000123456_2']) {
    check(key,{source:'agoda_email'},'9000123456','9000123456');
  }
});
test('explicit ID wins over a legacy key', () => {
  check('agoda_9000123456',{isAgoda:true,externalBookingId:'9000555555'},'sample','9000555555');
});
test('ordinary phone numbers are never converted into booking IDs', () => {
  assert.match(check('manual',{phone:'0801234567'},'0801234567',''), /0801234567/);
});
