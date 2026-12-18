// macOS diagnostic for the LabelWriter 450 Turbo. See docs/labelwriter-450-turbo.md.
// No USB open/claim, configuration change, bulk transfer, reset or print job.
#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/IOCFPlugIn.h>
#include <IOKit/usb/IOUSBLib.h>
#include <IOUSBHost/AppleUSBDescriptorParsing.h>
#include <stdio.h>

static int matches(io_service_t service, CFStringRef key, int expected) {
    CFTypeRef value = IORegistryEntryCreateCFProperty(service, key, NULL, 0);
    if (!value) return 0;
    int number = -1;
    int ok = CFGetTypeID(value) == CFNumberGetTypeID() &&
             CFNumberGetValue(value, kCFNumberIntType, &number);
    CFRelease(value);
    return ok && number == expected;
}

static int read_status(IOUSBDeviceInterface **device) {
    IOUSBConfigurationDescriptorPtr config = NULL;
    IOReturn result = (*device)->GetConfigurationDescriptorPtr(device, 0, &config);
    if (result || !config) {
        fprintf(stderr, "Cannot read configuration descriptor (0x%x).\n", result);
        return 2;
    }

    // Only query the observed bidirectional USB printer interface.
    const IOUSBInterfaceDescriptor *iface = IOUSBGetNextInterfaceDescriptor(config, NULL);
    if (config->bConfigurationValue != 1 || !iface || iface->bInterfaceNumber != 0 ||
        iface->bAlternateSetting != 0 || iface->bInterfaceClass != 7 ||
        iface->bInterfaceSubClass != 1 || iface->bInterfaceProtocol != 2) {
        fprintf(stderr, "Unexpected USB interface. Skipping status request.\n");
        return 2;
    }
    printf("0922:0021  configuration 1  interface 0  alternate 0  class 07/01/02\n");
    const IOUSBEndpointDescriptor *ep = NULL;
    while ((ep = IOUSBGetNextEndpointDescriptor(config, iface, (const IOUSBDescriptorHeader *)ep))) {
        if (IOUSBGetEndpointType(ep) != kUSBBulk) continue;
        printf("Bulk %s  0x%02x  max packet %d bytes\n",
               ep->bEndpointAddress & 0x80 ? "IN " : "OUT", ep->bEndpointAddress,
               USBToHostWord(ep->wMaxPacketSize));
    }

    UInt8 status = 0;
    IOUSBDevRequest request = {
        .bmRequestType = 0xa1, .bRequest = 1, .wValue = 0, .wIndex = 0,
        .wLength = 1, .pData = &status
    };
    result = (*device)->DeviceRequest(device, &request);
    if (result || request.wLenDone != 1) {
        fprintf(stderr, "GET_PORT_STATUS unavailable (0x%x, %u bytes).\n",
                result, (unsigned)request.wLenDone);
        return 2;
    }
    printf("GET_PORT_STATUS 0x%02x  selected=%d  paper_empty=%d  error=%d\n",
           status, !!(status & 0x10), !!(status & 0x20), !(status & 0x08));
    return 0; // A response proves communication, even when the device reports an error.
}

static int inspect(io_service_t service) {
    IOCFPlugInInterface **plugin = NULL;
    SInt32 score;
    IOReturn result = IOCreatePlugInInterfaceForService(service, kIOUSBDeviceUserClientTypeID,
                                                       kIOCFPlugInInterfaceID, &plugin, &score);
    if (result || !plugin) {
        fprintf(stderr, "Cannot access the USB device through IOKit (0x%x).\n", result);
        return 2;
    }
    IOUSBDeviceInterface **device = NULL;
    HRESULT hr = (*plugin)->QueryInterface(plugin, CFUUIDGetUUIDBytes(kIOUSBDeviceInterfaceID),
                                            (LPVOID *)&device);
    (*plugin)->Release(plugin);
    if (hr || !device) {
        fprintf(stderr, "Cannot obtain USB device interface (0x%x).\n", (unsigned)hr);
        return 2;
    }
    int code = read_status(device);
    (*device)->Release(device);
    return code;
}

int main(void) {
    io_iterator_t devices;
    if (IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("IOUSBHostDevice"),
                                     &devices)) {
        fprintf(stderr, "Cannot enumerate USB devices.\n");
        return 2;
    }
    int found = 0, code = 0;
    io_service_t service;
    while ((service = IOIteratorNext(devices))) {
        if (matches(service, CFSTR("idVendor"), 0x0922) &&
            matches(service, CFSTR("idProduct"), 0x0021)) {
            found++;
            if (inspect(service)) code = 2;
        }
        IOObjectRelease(service);
    }
    IOObjectRelease(devices);
    if (!found) fprintf(stderr, "No USB LabelWriter 450 Turbo (0922:0021) found.\n");
    return found ? code : 1;
}
