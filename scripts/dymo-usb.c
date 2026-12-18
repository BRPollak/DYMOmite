// macOS helper for exactly one USB LabelWriter 450 Turbo. No driver,
// configuration changes, resets, seized interfaces or automatic retries.
#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/IOCFPlugIn.h>
#include <IOKit/usb/IOUSBLib.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

enum { VENDOR = 0x0922, PRODUCT = 0x0021, NO_DEVICE = 1, FAILED = 2, UNCERTAIN = 3 };
typedef IOUSBInterfaceInterface182 **Printer;
typedef struct {
    UInt8 *data;
    unsigned count;
    UInt32 feed[100]; // Offset of each validated ESC G or ESC E.
    int controlled;
} Job;

static int fail(const char *message) {
    fprintf(stderr, "%s\n", message);
    return FAILED;
}

// An explicit count means a batch. Only accept canonical decimal 2–100.
static unsigned batch_count(const char *text) {
    if (*text == '0') return 0;
    unsigned count = 0;
    for (; *text; text++) {
        if (*text < '0' || *text > '9') return 0;
        count = count * 10 + (*text - '0');
        if (count > 100) return 0;
    }
    return count >= 2 ? count : 0;
}

// Check all pages before opening USB. Interpret bytes inside a row as
// pixels even if they happen to look like commands.
static int valid_job(Job *batch, size_t size) {
    const UInt8 *job = batch->data;
    unsigned count = batch->count;
    const UInt8 setup[] = { 0x1b, 'h', 0x1b, 'e', 0x1b, 'L' };
    const UInt8 width[] = { 0x1b, 'B', 0, 0x1b, 'D' };
    if (size < 14 || memcmp(job, setup, sizeof setup) ||
        memcmp(job + 8, width, sizeof width)) return 0;

    size_t limit = (job[6] << 8) | job[7]; // pitch plus 24 dots
    size_t bytes = job[13];
    const UInt8 blank[45] = { 0 };
    if (limit < 591 || limit > 924 || bytes < 21 || bytes > sizeof blank) return 0;
    size_t stride = bytes + 1;
    size_t at = 14;
    for (unsigned page = 1; page <= count; page++) {
        size_t rows = 0;
        while (at < size && job[at] == 0x16) {
            if (++rows > limit - 24 || size - at < stride) return 0;
            at += stride;
        }
        // Each page ends on its last inked row. No leading or extra feeds.
        if (!rows || !memcmp(job + at - bytes, blank, bytes)) return 0;
        if (size - at < 2 || job[at] != 0x1b || job[at + 1] != (page == count ? 'E' : 'G'))
            return 0;
        batch->feed[page - 1] = (UInt32)at;
        at += 2;
    }
    return at == size;
}

static int matches(io_service_t service, CFStringRef key, int expected) {
    CFTypeRef value = IORegistryEntryCreateCFProperty(service, key, NULL, 0);
    if (!value) return 0;
    int number = 0;
    int match = CFGetTypeID(value) == CFNumberGetTypeID() &&
                CFNumberGetValue(value, kCFNumberIntType, &number) && number == expected;
    CFRelease(value);
    return match;
}

static int find_device(io_service_t *device) {
    io_iterator_t devices;
    if (IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("IOUSBHostDevice"),
                                     &devices)) return fail("Cannot enumerate USB devices.");
    io_service_t service;
    while ((service = IOIteratorNext(devices))) {
        if (matches(service, CFSTR("idVendor"), VENDOR) &&
            matches(service, CFSTR("idProduct"), PRODUCT)) {
            if (*device) {
                IOObjectRelease(service);
                IOObjectRelease(*device);
                IOObjectRelease(devices);
                return fail("Connect only one USB LabelWriter 450 Turbo and check again.");
            }
            *device = service;
        } else {
            IOObjectRelease(service);
        }
    }
    IOObjectRelease(devices);
    if (*device) return 0;
    fprintf(stderr, "No USB LabelWriter 450 Turbo found. Check power and cable.\n");
    return NO_DEVICE;
}

static int query(io_service_t service, CFUUIDRef client, CFUUIDRef iid, LPVOID *result) {
    IOCFPlugInInterface **plugin = NULL;
    SInt32 score;
    if (IOCreatePlugInInterfaceForService(service, client, kIOCFPlugInInterfaceID,
                                         &plugin, &score) || !plugin) return 0;
    HRESULT hr = (*plugin)->QueryInterface(plugin, CFUUIDGetUUIDBytes(iid), result);
    (*plugin)->Release(plugin);
    return !hr && *result;
}

static Printer printer_interface(io_service_t device) {
    IOUSBDeviceInterface **usb = NULL;
    if (!query(device, kIOUSBDeviceUserClientTypeID, kIOUSBDeviceInterfaceID,
               (LPVOID *)&usb)) return NULL;
    IOUSBFindInterfaceRequest filter = {
        .bInterfaceClass = 7, .bInterfaceSubClass = 1, .bInterfaceProtocol = 2,
        .bAlternateSetting = 0
    };
    io_iterator_t interfaces;
    IOReturn result = (*usb)->CreateInterfaceIterator(usb, &filter, &interfaces);
    (*usb)->Release(usb);
    if (result) return NULL;
    io_service_t service = IOIteratorNext(interfaces);
    IOObjectRelease(interfaces);
    if (!service) return NULL;
    Printer printer = NULL;
    int ok = query(service, kIOUSBInterfaceUserClientTypeID, kIOUSBInterfaceInterfaceID182,
                   (LPVOID *)&printer);
    IOObjectRelease(service);
    return ok ? printer : NULL;
}

// IOKit pipe indices are not USB endpoint addresses. Resolve both from the
// active interface every time, under the same exclusive open used for I/O.
static int resolve_pipes(Printer p, UInt8 *input, UInt8 *output) {
    UInt8 config, number, alt, count;
    if ((*p)->GetConfigurationValue(p, &config) || config != 1 ||
        (*p)->GetInterfaceNumber(p, &number) || number != 0 ||
        (*p)->GetAlternateSetting(p, &alt) || alt != 0 ||
        (*p)->GetNumEndpoints(p, &count) || count != 2) return 0;
    for (UInt8 index = 1; index <= count; index++) {
        UInt8 direction, endpoint, type, interval;
        UInt16 packet;
        if ((*p)->GetPipeProperties(p, index, &direction, &endpoint, &type, &packet, &interval) ||
            endpoint != 2 || type != kUSBBulk || packet != 64) return 0;
        if (direction == kUSBIn) *input = index;
        if (direction == kUSBOut) *output = index;
    }
    return *input && *output;
}

// Hold back each short feed until the next label is authorized. A stop
// then produces exactly the bytes of a shorter job, with one final ESC E.
// No writes are interrupted and a failed write is never repeated.
static int transfer(Printer p, UInt8 output, Job *job) {
    uint64_t deadline = clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1000000 + 10000 + 5000 * (job->count - 1);
    UInt32 start = 0;
    for (unsigned page = 0; page < job->count; page++) {
        int stop = 0;
        if (job->controlled) {
            // Each '?' asks the server whether to start another label.
            // Only a completed USB write gets us to the next question.
            if (putchar('?') == EOF || fflush(stdout)) return UNCERTAIN;
            int answer = getchar();
            if (answer != 'Y' && answer != 'N') return UNCERTAIN;
            stop = answer == 'N';
            if (stop && !page) break;
        }
        UInt32 end = job->feed[page];
        if (stop) {
            job->data[start + 1] = 'E';
            end = start + 2;
        } else if (page + 1 == job->count) {
            end += 2; // Include the final tear-off in the last write.
        }
        uint64_t now = clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1000000;
        UInt32 remaining = now < deadline ? (UInt32)(deadline - now) : 0;
        UInt32 idle = remaining < 3000 ? remaining : 3000;
        if (!remaining || (*p)->WritePipeTO(p, output, job->data + start, end - start, idle, remaining)) {
            fprintf(stderr, "USB transfer interrupted. Check the output before trying again.\n");
            return UNCERTAIN;
        }
        if (stop) break;
        start = end;
    }
    return 0;
}

static int run(Printer p, const char *id, Job *job) {
    UInt8 input = 0, output = 0;
    if (!resolve_pipes(p, &input, &output)) return fail("Unexpected DYMO USB interface.");
    UInt8 port = 0;
    IOUSBDevRequestTO request = {
        .bmRequestType = 0xa1, .bRequest = 1, .wValue = 0, .wIndex = 0,
        .wLength = 1, .pData = &port, .noDataTimeout = 1000, .completionTimeout = 2000
    };
    if ((*p)->ControlRequestTO(p, 0, &request) || request.wLenDone != 1)
        return fail("No USB status reply. Check the printer and cable.");
    if (!job) {
        printf("{\"id\":\"%s\",\"status\":%u}\n", id, (unsigned)port);
        return 0;
    }
    if ((port & 0x38) != 0x18) return fail("Printer is no longer ready. Check the roll and printer.");

    // Only after print confirmation. ESC A has different flags from the USB
    // control request. Require ready and top of form, with all fault bits clear.
    UInt8 poll[] = { 0x1b, 'A' }, status = 0;
    UInt32 size = 1;
    if ((*p)->WritePipeTO(p, output, poll, sizeof poll, 1000, 2000) ||
        (*p)->ReadPipeTO(p, input, &status, &size, 1000, 2000) || size != 1)
        return fail("No DYMO status reply. Check the USB connection and printer.");
    if (status & 0x40) return fail("The printer reports a jam. Check the label path.");
    if (status & 0x20) return fail("The printer is out of labels. Check the roll.");
    if (status & 0x80) return fail("The printer reports an error. Check the printer and roll.");
    if ((status & 0x03) != 0x03)
        return fail("Printer is not ready at the start of a label. Check the roll position.");

    return transfer(p, output, job);
}

static int use_printer(const char *expected_id, Job *job) {
    io_service_t device = IO_OBJECT_NULL;
    int result = find_device(&device);
    if (result) return result;
    uint64_t entry;
    char id[21];
    if (IORegistryEntryGetRegistryEntryID(device, &entry)) {
        IOObjectRelease(device);
        return fail("Cannot identify the attached printer. Check again.");
    }
    snprintf(id, sizeof id, "%" PRIu64, entry);
    if (expected_id && strcmp(id, expected_id)) {
        IOObjectRelease(device);
        return fail("The USB printer changed. Check the printer again.");
    }
    Printer p = printer_interface(device);
    IOObjectRelease(device);
    if (!p) return fail("Cannot access the DYMO USB interface. Check the connection and Mac permissions.");
    if ((*p)->USBInterfaceOpen(p)) {
        result = fail("Cannot open the USB printer. Close other printing apps and check again.");
    } else {
        result = run(p, id, job);
        (*p)->USBInterfaceClose(p);
    }
    (*p)->Release(p);
    return result;
}

static int dispatch(int argc, char **argv, int (*send_job)(const char *, Job *)) {
    if (argc == 2 && !strcmp(argv[1], "status")) return send_job(NULL, NULL);
    int validate = (argc == 2 || argc == 3) && !strcmp(argv[1], "validate");
    int print = (argc == 3 || argc == 4) && !strcmp(argv[1], "print");
    int controlled = argc == 5 && !strcmp(argv[1], "batch");
    if (!validate && !print && !controlled)
        return fail("Usage: dymo-usb status | validate [count] | print <id> [count] | batch <id> <count> <bytes>");
    int explicit_count = (validate && argc == 3) || (print && argc == 4);
    unsigned count = controlled ? batch_count(argv[3]) : explicit_count ? batch_count(argv[argc - 1]) : 1;
    if (!count) return fail("Specify a batch of 2–100 labels or omit the count for one label.");

    size_t capacity = 14 + count * (900 * 46 + 2);
    // For a controlled batch stdin stays open for the Y/N replies.
    if (controlled) {
        char *end;
        unsigned long length = strtoul(argv[4], &end, 10);
        if (*end || !length || length > capacity) return fail("Invalid batch length.");
        capacity = length;
    }
    Job job = { .data = malloc(capacity), .count = count, .controlled = controlled };
    if (!job.data) return fail("Cannot allocate the DYMO raster.");
    size_t size = fread(job.data, 1, capacity, stdin);
    int result = 0;
    if ((controlled ? size != capacity : (size == capacity && fgetc(stdin) != EOF)) ||
        ferror(stdin) || !valid_job(&job, size))
        result = fail("Invalid DYMO raster or label count.");
    else if (!validate)
        result = send_job(argv[2], &job);
    free(job.data);
    return result;
}

int main(int argc, char **argv) {
    return dispatch(argc, argv, use_printer);
}
