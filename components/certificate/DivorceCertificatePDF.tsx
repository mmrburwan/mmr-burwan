import '../../utils/polyfills';
import '../../utils/pdfFonts';
import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet, Font } from '@react-pdf/renderer';
import { DivorceApplication } from '../../types';
import { safeFormatDate } from '../../utils/dateUtils';
import { isTripleTalaq, formatDivorceTypeDisplay } from '../../utils/divorceUtils';

// Helper function to get image URL for local assets
const getImageUrl = (path: string): string => {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const baseUrl = typeof window !== 'undefined'
    ? window.location.origin
    : 'https://mmrburwan.netlify.app';
  return `${baseUrl}${path}`;
};

// Register Times font family
Font.register({
  family: 'Times',
  fonts: [
    { src: '/fonts/times.ttf', fontWeight: 'normal', fontStyle: 'normal' },
    { src: '/fonts/timesbd.ttf', fontWeight: 'bold', fontStyle: 'normal' },
    { src: '/fonts/timesi.ttf', fontWeight: 'normal', fontStyle: 'italic' },
    { src: '/fonts/timesbi.ttf', fontWeight: 'bold', fontStyle: 'italic' },
  ],
});

// Register Arial font family
Font.register({
  family: 'Arial',
  fonts: [
    { src: '/fonts/arial.ttf', fontWeight: 'normal' },
    { src: '/fonts/arialbd.ttf', fontWeight: 'bold' },
  ],
});

// Register Calibri font family
Font.register({
  family: 'Calibri',
  fonts: [
    { src: '/fonts/calibri.ttf', fontWeight: 'normal' },
    { src: '/fonts/calibrib.ttf', fontWeight: 'bold' },
  ],
});

// Register Old English font
Font.register({
  family: 'OldEnglish',
  src: '/fonts/OLDENGL.TTF',
});

// Register Script MT Bold font
Font.register({
  family: 'ScriptMTBold',
  src: '/fonts/SCRIPTBL.TTF',
});

// Prevent words from splitting/hyphenating across lines in the certificate
Font.registerHyphenationCallback((word) => [word]);

export interface FormattedAddressLines {
  line1: string;
  line2: string;
  line3: string;
}

const formatAddressLines = (address: any): FormattedAddressLines => {
  if (!address) {
    return { line1: 'N/A', line2: '', line3: '' };
  }

  if (typeof address === 'string') {
    const raw = address.trim();
    if (!raw || raw === 'N/A') {
      return { line1: 'N/A', line2: '', line3: '' };
    }

    const villMatch = raw.match(/VILL-?\s*([^,]+)/i);
    const poMatch = raw.match(/P\.?O\.?-?\s*([^,]+)/i);
    const psMatch = raw.match(/P\.?S\.?-?\s*([^,]+)/i);
    const distMatch = raw.match(/DIST-?\s*([^,]+)/i);
    const pinMatch = raw.match(/PIN-?\s*(\d+)/i);

    let state = '';
    const stateMatch = raw.match(/(?:DIST-?[^,]+,\s*)([A-Za-z\s]+?)(?:,\s*PIN|$)/i);
    if (stateMatch) {
      state = stateMatch[1].trim().toUpperCase();
    } else if (/WEST BENGAL/i.test(raw)) {
      state = 'WEST BENGAL';
    }

    if (villMatch || poMatch || psMatch || distMatch || pinMatch) {
      const line1Parts: string[] = [];
      if (villMatch) line1Parts.push(`VILL- ${villMatch[1].trim().toUpperCase()}`);
      if (poMatch) line1Parts.push(`P.O- ${poMatch[1].trim().toUpperCase()}`);

      const line2Parts: string[] = [];
      if (psMatch) line2Parts.push(`P.S- ${psMatch[1].trim().toUpperCase()}`);
      if (distMatch) line2Parts.push(`DIST- ${distMatch[1].trim().toUpperCase()}`);

      const line3Parts: string[] = [];
      if (state) line3Parts.push(state);
      if (pinMatch) line3Parts.push(`PIN- ${pinMatch[1].trim()}`);

      return {
        line1: line1Parts.length > 0 ? line1Parts.join(', ') + (line2Parts.length > 0 || line3Parts.length > 0 ? ',' : '') : '',
        line2: line2Parts.length > 0 ? line2Parts.join(', ') + (line3Parts.length > 0 ? ',' : '') : '',
        line3: line3Parts.join(', '),
      };
    }

    return { line1: raw, line2: '', line3: '' };
  }

  const village = address.villageStreet || address.street || '';
  const postOffice = address.postOffice || address.city || '';
  const policeStation = address.policeStation || '';
  const district = address.district || address.city || '';
  const state = address.state || '';
  const zipCode = address.zipCode || '';

  const line1Parts: string[] = [];
  if (village) {
    const cleanVillage = village.toUpperCase().replace(/^VILL-?\s*/i, '').trim();
    line1Parts.push(`VILL- ${cleanVillage}`);
  }
  if (postOffice) {
    const cleanPostOffice = postOffice.toUpperCase().replace(/^P\.?O\.?-?\s*/i, '').trim();
    line1Parts.push(`P.O- ${cleanPostOffice}`);
  }

  const line2Parts: string[] = [];
  if (policeStation) {
    const cleanPoliceStation = policeStation.toUpperCase().replace(/^P\.?S\.?-?\s*/i, '').trim();
    line2Parts.push(`P.S- ${cleanPoliceStation}`);
  }
  if (district) {
    const cleanDistrict = district.toUpperCase().replace(/^DIST-?\s*/i, '').trim();
    line2Parts.push(`DIST- ${cleanDistrict}`);
  }

  const line3Parts: string[] = [];
  if (state) {
    line3Parts.push(state.toUpperCase().trim());
  }
  if (zipCode) {
    const cleanZip = String(zipCode).toUpperCase().replace(/^PIN-?\s*/i, '').trim();
    line3Parts.push(`PIN- ${cleanZip}`);
  }

  if (line1Parts.length === 0 && line2Parts.length === 0 && line3Parts.length === 0) {
    return { line1: 'N/A', line2: '', line3: '' };
  }

  return {
    line1: line1Parts.length > 0 ? line1Parts.join(', ') + (line2Parts.length > 0 || line3Parts.length > 0 ? ',' : '') : '',
    line2: line2Parts.length > 0 ? line2Parts.join(', ') + (line3Parts.length > 0 ? ',' : '') : '',
    line3: line3Parts.join(', '),
  };
};

const getAddressFontSize = (addr: FormattedAddressLines): number => {
  const maxLen = Math.max(
    addr.line1 ? addr.line1.length : 0,
    addr.line2 ? addr.line2.length : 0,
    addr.line3 ? addr.line3.length : 0
  );
  if (maxLen > 48) return 8;
  if (maxLen > 42) return 8.5;
  if (maxLen > 36) return 9.5;
  if (maxLen > 30) return 10.5;
  return 11;
};

const formatAadhaar = (aadhaar: string | undefined): string => {
  if (!aadhaar || aadhaar === 'N/A') return 'N/A';
  const cleaned = aadhaar.replace(/\D/g, '');
  if (cleaned.length === 12) {
    return `${cleaned.slice(0, 4)} ${cleaned.slice(4, 8)} ${cleaned.slice(8, 12)}`;
  }
  if (cleaned.length > 4) {
    return cleaned.match(/.{1,4}/g)?.join(' ') || aadhaar;
  }
  return aadhaar;
};

interface DivorceCertificatePDFProps {
  application: DivorceApplication;
  certificateData: {
    verificationId: string;
    registrationDate: string;
    consecutiveNumber: string;
    book: string;
    volNo: string;
    serialNo: string;
    page: string;
    divorceDate?: string;
    divorceType?: string;
    talaqDate1?: string;
    talaqDate2?: string;
    talaqDate3?: string;
    marriageCertificateNumber?: string;
    registrarName: string;
    registrarLicense: string;
    registrarQualifications?: string;
    registrarOffice: string;
    registrarPhone: string;
    registrarEmail: string;
    husbandFirstName: string;
    husbandLastName: string;
    husbandFatherName: string;
    wifeFirstName: string;
    wifeLastName: string;
    wifeFatherName: string;
  };
  jointPhotoDataUrl?: string | null;
  qrCodeImage?: string | null;
  borderImageDataUrl?: string | null;
  emblemImageDataUrl?: string | null;
}

const GOLD = '#8B6914';
const BLACK = '#000000';
const WHITE = '#FFFFFF';

const styles = StyleSheet.create({
  page: {
    position: 'relative',
    backgroundColor: WHITE,
  },
  borderContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  },
  borderImage: {
    width: '100%',
    height: '100%',
    objectFit: 'fill',
  },
  content: {
    position: 'relative',
    zIndex: 1,
    padding: '48 45 30 45',
  },

  // ===== HEADER =====
  header: {
    textAlign: 'center',
    marginBottom: 4,
  },
  emblemContainer: {
    width: 46,
    height: 46,
    alignSelf: 'center',
    marginBottom: 2,
  },
  emblem: {
    width: 46,
    height: 46,
    objectFit: 'contain',
  },
  govTitle: {
    fontFamily: 'Times',
    fontSize: 16,
    fontWeight: 'bold',
    color: BLACK,
    marginBottom: 1,
  },
  lawDeptBox: {
    backgroundColor: WHITE,
    padding: '2 15',
    marginBottom: 2,
    alignSelf: 'center',
  },
  lawDeptText: {
    fontFamily: 'Times',
    fontSize: 16,
    fontWeight: 'bold',
    color: BLACK,
    textDecoration: 'underline',
  },
  officeTitle: {
    fontFamily: 'Times',
    fontSize: 11,
    fontWeight: 'bold',
    color: BLACK,
    marginBottom: 1,
  },
  officeAddress: {
    fontFamily: 'Arial',
    fontSize: 9,
    fontWeight: 'bold',
    color: BLACK,
    marginBottom: 1,
  },
  actText: {
    fontFamily: 'Arial',
    fontSize: 9,
    fontWeight: 'bold',
    color: BLACK,
  },

  // ===== CERTIFICATE TITLE =====
  titleSection: {
    textAlign: 'center',
    marginTop: 2,
    marginBottom: 4,
  },
  certificateTitle: {
    fontFamily: 'OldEnglish',
    fontSize: 30,
    color: '#3A1F03',
    marginBottom: 4,
    textDecoration: 'underline',
  },
  introText: {
    fontFamily: 'Times',
    fontSize: 10,
    fontStyle: 'italic',
    color: '#874313',
    lineHeight: 1.3,
    paddingHorizontal: 10,
    textAlign: 'center',
    marginBottom: 4,
  },

  // ===== CONSECUTIVE ROW =====
  consecutiveRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 5,
    marginBottom: 4,
  },
  consecutiveText: {
    fontFamily: 'Times',
    fontSize: 11,
    color: BLACK,
  },
  boldText: {
    fontWeight: 'bold',
  },

  // ===== DETAILS BOXES =====
  detailsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4,
  },
  detailBox: {
    flex: 1,
    border: `1.5 solid ${GOLD}`,
  },
  detailBoxHeader: {
    padding: '2 8',
  },
  detailBoxTitle: {
    fontFamily: 'Times',
    fontSize: 12,
    fontWeight: 'bold',
    color: '#833C0B',
    textDecoration: 'underline',
  },
  detailBoxBody: {
    padding: '2 8',
  },
  fieldRow: {
    flexDirection: 'row',
    marginBottom: 0.2,
  },
  fieldLabel: {
    fontFamily: 'Times',
    fontSize: 12,
    fontWeight: 'bold',
    color: BLACK,
    width: 55,
  },
  fieldValue: {
    fontFamily: 'Times',
    fontSize: 12,
    color: BLACK,
    flex: 1,
  },
  addressBlock: {
    marginTop: 0.5,
  },
  addressTitle: {
    fontFamily: 'Times',
    fontSize: 12,
    fontWeight: 'bold',
    color: BLACK,
    textDecoration: 'underline',
    marginBottom: 0.2,
  },
  addressValue: {
    fontFamily: 'Times',
    fontSize: 12,
    color: BLACK,
    lineHeight: 1.1,
  },

  // ===== SECTION BOXES =====
  sectionBox: {
    marginBottom: 2,
  },
  sectionTitle: {
    fontFamily: 'Times',
    fontSize: 11,
    fontWeight: 'bold',
    color: '#833C0B',
    textDecoration: 'underline',
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 0.5,
  },
  sectionLabel: {
    fontFamily: 'Times',
    fontSize: 10,
    fontWeight: 'bold',
    color: BLACK,
  },
  sectionValue: {
    fontFamily: 'Times',
    fontSize: 10,
    color: BLACK,
  },

  // ===== REGISTRATION & DIVORCE DETAILS CONTENT =====
  regDetailsContent: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 1,
  },
  regItem: {
    flexDirection: 'row',
  },
  divorceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 1,
  },
  divorceDatesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 16,
    marginTop: 1.5,
  },

  // ===== REGISTRAR BOX =====
  registrarBox: {
    marginBottom: 4,
  },
  registrarTitle: {
    fontFamily: 'Times',
    fontSize: 11,
    fontWeight: 'bold',
    fontStyle: 'italic',
    color: '#833C0B',
    textDecoration: 'underline',
    marginBottom: 1,
  },
  registrarRow: {
    flexDirection: 'row',
    marginBottom: 0.5,
    flexWrap: 'nowrap',
  },
  registrarLabel: {
    fontFamily: 'Times',
    fontSize: 10,
    fontWeight: 'bold',
    color: BLACK,
  },
  registrarValue: {
    fontFamily: 'Times',
    fontSize: 10,
    color: BLACK,
  },
  registrarValueBold: {
    fontFamily: 'Times',
    fontSize: 10,
    fontWeight: 'bold',
    color: BLACK,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 0.5,
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    width: 14,
    height: 14,
    marginRight: 6,
    objectFit: 'contain',
  },

  // ===== BOTTOM SECTION =====
  bottomSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 3,
  },
  couplePhotoBox: {
    width: 127.5,
    height: 85,
    backgroundColor: '#f5f5f5',
  },
  qrSection: {
    alignItems: 'flex-end',
  },
  qrBox: {
    width: 68,
    height: 68,
    border: `1.5 solid ${GOLD}`,
    backgroundColor: '#f5f5f5',
  },

  // ===== SIGNATURE =====
  signatureSection: {
    position: 'absolute',
    bottom: 50,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 2,
  },
  signatureLine: {
    width: 200,
    borderTop: `1 solid ${BLACK}`,
    marginBottom: 4,
  },
  signatureText: {
    fontFamily: 'ScriptMTBold',
    fontSize: 11,
    color: BLACK,
  },
});

export const DivorceCertificatePDF: React.FC<DivorceCertificatePDFProps> = ({
  application,
  certificateData,
  jointPhotoDataUrl,
  qrCodeImage,
  borderImageDataUrl,
  emblemImageDataUrl,
}) => {
  const userDetails = application.userDetails || {};
  const partnerDetails = (application.partnerForm as any) || {};
  const userAddress = application.userAddress || {};
  const userCurrentAddress = application.userCurrentAddress || {};
  const partnerAddress = application.partnerAddress || {};
  const partnerCurrentAddress = application.partnerCurrentAddress || {};

  const hasUserCurrentAddress = userCurrentAddress.villageStreet || userCurrentAddress.street;
  const hasPartnerCurrentAddress = partnerCurrentAddress.villageStreet || partnerCurrentAddress.street;

  const userPresentAddr = formatAddressLines(hasUserCurrentAddress ? userCurrentAddress : userAddress);
  const userPermanentAddr = formatAddressLines(userAddress);
  const partnerPresentAddr = formatAddressLines(hasPartnerCurrentAddress ? partnerCurrentAddress : partnerAddress);
  const partnerPermanentAddr = formatAddressLines(partnerAddress);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Border Background */}
        <View style={styles.borderContainer}>
          {borderImageDataUrl && (
            <Image
              src={borderImageDataUrl}
              style={styles.borderImage}
              cache={false}
            />
          )}
        </View>

        {/* Content */}
        <View style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.emblemContainer}>
              {emblemImageDataUrl && (
                <Image
                  src={emblemImageDataUrl}
                  style={styles.emblem}
                  cache={false}
                />
              )}
            </View>
            <Text style={styles.govTitle}>GOVERNMENT OF WEST BENGAL</Text>
            <View style={styles.lawDeptBox}>
              <Text style={styles.lawDeptText}>LAW DEPARTMENT</Text>
            </View>
            <Text style={styles.officeTitle}>OFFICE OF THE MUHAMMADAN MARRIAGE REGISTRAR & QAAZI</Text>
            <Text style={styles.officeAddress}>VILL.& P.O. GRAMSHALIKA, P.S. BURWAN, DIST. MURSHIDABAD, PIN- 742132</Text>
            <Text style={styles.actText}>Under The Bengal Muhammadan Marriages and Divorces Registration Act- 1876.</Text>
          </View>

          {/* Certificate Title */}
          <View style={styles.titleSection}>
            <Text style={styles.certificateTitle}>Certificate Of Divorce</Text>
            <Text style={styles.introText}>
              This is to certify that the divorce has been Registered between the following husband and wife details under the Bengal Muhammadan Marriages and Divorces Registration Act- 1876 & Under the Indian Qaazi's Act-1880.
            </Text>
          </View>

          {/* Certificate Number Row */}
          <View style={styles.consecutiveRow}>
            <Text style={styles.consecutiveText}>
              <Text style={styles.boldText}>Certificate Number: {certificateData.consecutiveNumber}</Text>
            </Text>
            <Text style={styles.consecutiveText}>
              <Text style={styles.boldText}>Registration Date: {safeFormatDate(certificateData.registrationDate, 'dd-MM-yyyy')}</Text>
            </Text>
          </View>

          {/* Details - Husband & Wife */}
          <View style={styles.detailsRow}>
            {/* Husband */}
            <View style={styles.detailBox}>
              <View style={styles.detailBoxHeader}>
                <Text style={styles.detailBoxTitle}>Details of Husband</Text>
              </View>
              <View style={styles.detailBoxBody}>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Name:</Text>
                  <Text style={styles.fieldValue}>{(certificateData.husbandFirstName + ' ' + certificateData.husbandLastName).toUpperCase()}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>S/O:</Text>
                  <Text style={styles.fieldValue}>{certificateData.husbandFatherName.toUpperCase()}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>DOB:</Text>
                  <Text style={styles.fieldValue}>{(userDetails as any).dateOfBirth ? safeFormatDate((userDetails as any).dateOfBirth, 'dd-MM-yyyy') : 'N/A'}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Aadhaar:</Text>
                  <Text style={styles.fieldValue}>{formatAadhaar((userDetails as any).aadhaarNumber)}</Text>
                </View>

                <View style={styles.addressBlock}>
                  <Text style={styles.addressTitle}>Present Address:</Text>
                  {userPresentAddr.line1 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(userPresentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {userPresentAddr.line1}
                    </Text>
                  ) : null}
                  {userPresentAddr.line2 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(userPresentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {userPresentAddr.line2}
                    </Text>
                  ) : null}
                  {userPresentAddr.line3 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(userPresentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {userPresentAddr.line3}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.addressBlock}>
                  <Text style={styles.addressTitle}>Permanent Address:</Text>
                  {userPermanentAddr.line1 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(userPermanentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {userPermanentAddr.line1}
                    </Text>
                  ) : null}
                  {userPermanentAddr.line2 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(userPermanentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {userPermanentAddr.line2}
                    </Text>
                  ) : null}
                  {userPermanentAddr.line3 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(userPermanentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {userPermanentAddr.line3}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>

            {/* Wife */}
            <View style={styles.detailBox}>
              <View style={styles.detailBoxHeader}>
                <Text style={styles.detailBoxTitle}>Details of Wife</Text>
              </View>
              <View style={styles.detailBoxBody}>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Name:</Text>
                  <Text style={styles.fieldValue}>{(certificateData.wifeFirstName + ' ' + certificateData.wifeLastName).toUpperCase()}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>D/O:</Text>
                  <Text style={styles.fieldValue}>{certificateData.wifeFatherName.toUpperCase()}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>DOB:</Text>
                  <Text style={styles.fieldValue}>{(partnerDetails as any).dateOfBirth ? safeFormatDate((partnerDetails as any).dateOfBirth, 'dd-MM-yyyy') : 'N/A'}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Aadhaar:</Text>
                  <Text style={styles.fieldValue}>{formatAadhaar((partnerDetails as any).aadhaarNumber || (partnerDetails as any).idNumber)}</Text>
                </View>

                <View style={styles.addressBlock}>
                  <Text style={styles.addressTitle}>Present Address:</Text>
                  {partnerPresentAddr.line1 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(partnerPresentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {partnerPresentAddr.line1}
                    </Text>
                  ) : null}
                  {partnerPresentAddr.line2 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(partnerPresentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {partnerPresentAddr.line2}
                    </Text>
                  ) : null}
                  {partnerPresentAddr.line3 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(partnerPresentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {partnerPresentAddr.line3}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.addressBlock}>
                  <Text style={styles.addressTitle}>Permanent Address:</Text>
                  {partnerPermanentAddr.line1 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(partnerPermanentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {partnerPermanentAddr.line1}
                    </Text>
                  ) : null}
                  {partnerPermanentAddr.line2 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(partnerPermanentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {partnerPermanentAddr.line2}
                    </Text>
                  ) : null}
                  {partnerPermanentAddr.line3 ? (
                    <Text
                      style={{
                        ...styles.addressValue,
                        fontSize: getAddressFontSize(partnerPermanentAddr),
                      }}
                      hyphenationCallback={(word) => [word]}
                    >
                      {partnerPermanentAddr.line3}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
          </View>

          {/* Divorce Particulars */}
          <View style={styles.sectionBox}>
            <Text style={styles.sectionTitle}>Divorce Particulars:</Text>
            {/* First Line: Type of Divorce */}
            <View style={styles.divorceRow}>
              <Text style={styles.sectionLabel}>Type of Divorce: </Text>
              <Text style={styles.sectionValue}>
                {formatDivorceTypeDisplay(certificateData.divorceType)}
              </Text>
            </View>

              {/* Second Line: Date(s) - Only show 3 Talaq dates for Talaq by Husband (Register B) */ }
            {isTripleTalaq(certificateData.divorceType) ? (
              <View style={styles.divorceDatesRow}>
                <View style={styles.regItem}>
                  <Text style={styles.sectionLabel}>Date of 1st Talaq: </Text>
                  <Text style={styles.sectionValue}>
                    {certificateData.talaqDate1 ? safeFormatDate(certificateData.talaqDate1, 'dd-MM-yyyy') : (certificateData.divorceDate ? safeFormatDate(certificateData.divorceDate, 'dd-MM-yyyy') : 'N/A')}
                  </Text>
                </View>
                <View style={styles.regItem}>
                  <Text style={styles.sectionLabel}>Date of 2nd Talaq: </Text>
                  <Text style={styles.sectionValue}>
                    {certificateData.talaqDate2 ? safeFormatDate(certificateData.talaqDate2, 'dd-MM-yyyy') : (certificateData.divorceDate ? safeFormatDate(certificateData.divorceDate, 'dd-MM-yyyy') : 'N/A')}
                  </Text>
                </View>
                <View style={styles.regItem}>
                  <Text style={styles.sectionLabel}>Date of 3rd Talaq: </Text>
                  <Text style={styles.sectionValue}>
                    {certificateData.talaqDate3 ? safeFormatDate(certificateData.talaqDate3, 'dd-MM-yyyy') : (certificateData.divorceDate ? safeFormatDate(certificateData.divorceDate, 'dd-MM-yyyy') : 'N/A')}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.divorceDatesRow}>
                <View style={styles.regItem}>
                  <Text style={styles.sectionLabel}>Date of Divorce: </Text>
                  <Text style={styles.sectionValue}>
                    {certificateData.divorceDate ? safeFormatDate(certificateData.divorceDate, 'dd-MM-yyyy') : 'N/A'}
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* Registration Details */}
          <View style={styles.sectionBox}>
            <Text style={styles.sectionTitle}>Registration Details:</Text>
            <View style={styles.regDetailsContent}>
              <View style={styles.regItem}>
                <Text style={styles.sectionLabel}>Date: </Text>
                <Text style={styles.sectionValue}>{safeFormatDate(certificateData.registrationDate, 'dd-MM-yyyy')}</Text>
              </View>
              <View style={styles.regItem}>
                <Text style={styles.sectionLabel}>Book: </Text>
                <Text style={styles.sectionValue}>{certificateData.book}</Text>
              </View>
              <View style={styles.regItem}>
                <Text style={styles.sectionLabel}>Vol No: </Text>
                <Text style={styles.sectionValue}>{certificateData.volNo}</Text>
              </View>
              <View style={styles.regItem}>
                <Text style={styles.sectionLabel}>Serial No: </Text>
                <Text style={styles.sectionValue}>{certificateData.serialNo}</Text>
              </View>
              <View style={styles.regItem}>
                <Text style={styles.sectionLabel}>Page: </Text>
                <Text style={styles.sectionValue}>{certificateData.page}.</Text>
              </View>
            </View>
          </View>

          {/* Registrar Details */}
          <View style={styles.registrarBox}>
            <Text style={styles.registrarTitle}>Muhammadan Marriage Registrar & Qaazi Details:</Text>

            {/* Conditional rendering based on registrar type */}
            {certificateData.registrarQualifications ? (
              // MD Ismail Khan format: Name (left) with License and Sanad No (right) on same line, then Qualifications below
              <>
                <View style={[styles.registrarRow, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
                  <View style={{ flex: 2, paddingRight: 15 }}>
                    <Text style={styles.registrarValue}>
                      SENIOR MUFTI MAULANA AL-HAJJ <Text style={styles.registrarValueBold}>MD ISMAIL KHAN</Text>
                    </Text>
                  </View>
                  <View style={{ flex: 1, flexShrink: 0 }}>
                    <Text style={styles.registrarValue}>
                      <Text style={styles.registrarValueBold}>License and Sanad No:</Text> {certificateData.registrarLicense}
                    </Text>
                  </View>
                </View>
                <View style={styles.registrarRow}>
                  <Text style={styles.registrarValue}>{certificateData.registrarQualifications}</Text>
                </View>
              </>
            ) : (
              // Minhajul Islam Khan format: Name, Licence No
              <>
                <View style={styles.registrarRow}>
                  <Text style={styles.registrarLabel}>Name: </Text>
                  <Text style={styles.registrarValue}>{certificateData.registrarName}</Text>
                </View>
                <View style={styles.registrarRow}>
                  <Text style={styles.registrarLabel}>Licence No: </Text>
                  <Text style={styles.registrarValue}>{certificateData.registrarLicense}</Text>
                </View>
              </>
            )}
            <View style={styles.registrarRow}>
              <Text style={styles.registrarLabel}>Office Address: </Text>
              <Text style={styles.registrarValue}>{certificateData.registrarOffice}</Text>
            </View>
            <View style={styles.contactRow}>
              <Text style={[styles.registrarLabel, { marginRight: 6 }]}>Contact: </Text>
              <View style={[styles.contactItem, { marginRight: 20 }]}>
                <Image
                  src={getImageUrl("/icons/mail.png")}
                  style={styles.icon}
                  cache={false}
                />
                <Text style={styles.registrarValue}>{certificateData.registrarEmail}</Text>
              </View>
              <View style={styles.contactItem}>
                <Image
                  src={getImageUrl("/icons/world.png")}
                  style={styles.icon}
                  cache={false}
                />
                <Text style={styles.registrarValue}>mmrburwan.com</Text>
              </View>
            </View>
          </View>

          {/* Bottom - Couple Photo and QR */}
          <View style={styles.bottomSection}>
            {jointPhotoDataUrl ? (
              <View style={styles.couplePhotoBox}>
                <Image
                  src={jointPhotoDataUrl}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  cache={false}
                />
              </View>
            ) : (
              <View style={{ width: 127.5, height: 85 }} />
            )}
            <View style={styles.qrSection}>
              {qrCodeImage ? (
                <Image
                  src={qrCodeImage}
                  style={{ width: 68, height: 68 }}
                  cache={false}
                />
              ) : (
                <View style={styles.qrBox} />
              )}
            </View>
          </View>
        </View>

        {/* Signature - Fixed in place on the page for every application */}
        <View style={styles.signatureSection}>
          <View style={styles.signatureLine} />
          <Text style={styles.signatureText}>Signature of Registrar with Seal</Text>
        </View>
      </Page>
    </Document>
  );
};

export default DivorceCertificatePDF;
